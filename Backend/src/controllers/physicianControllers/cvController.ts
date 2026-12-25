import express, { Request, Response } from "express";
import CvDoctorUpdate from '../../models/CvUpdate';
import { supabase } from "../../utils/supabase";
import { cvPathForOwner } from "../../services/cvStorage";
import { signedInUser } from "../../middleware/requireAuth";
import { auditMutation } from "../../utils/auditLog";

interface MulterRequest extends Request {
    file?: Express.Multer.File;
}

exports.viewDoctorsCv = async (req: Request, res: Response) => {
    try {
        const { yourName } = req.query; // Get the name query parameter (e.g., "mok")
        const safeName = parseSearchTerm(yourName);
        if (!safeName) {
            return res.status(400).json({ message: 'Name query is required' });
        }

        // Use escaped regex to find names that start with the input (case-insensitive)
        const users = await CvDoctorUpdate.find(
            { yourName: { $regex: `^${safeName}`, $options: 'i' } }, // Match yourName field
            { yourName: 1, _id: 0 } // Only return the yourName field
        ).limit(5); // Limit to 5 suggestions for performance

        const names = users.map(user => user.yourName); // Extract yourName into an array
        res.status(200).json(names);
    } catch (error) {
        console.error('Doctor CV operation failed:', error instanceof Error ? error.name : 'unknown error');
        res.status(500).json({ message: 'Server error' });
    }
};

exports.getDoctorCv = async (req: Request, res: Response) => {
    try {
        const { yourName } = req.query;

        if (typeof yourName !== 'string' || !yourName) {
            return res.status(400).json({ message: 'Name query is required' });
        }

        const user = await CvDoctorUpdate.findOne({ yourName });
        if (!user) {
            return res.status(404).json({ message: 'Doctor not found' });
        }
        res.status(200).json(user);
    } catch (error) {
        console.error('Doctor CV operation failed:', error instanceof Error ? error.name : 'unknown error');
        res.status(500).json({ message: 'Server error' });
    }
};

export const addDoctorCv = async (req: Request, res: Response) => {
    try {
  
        const { resumeRawUrl, certificationInput: certInput, userId: _ignoredUserId, ...bodyData } = req.body;
        const userId = signedInUser(req).id;

        // Validate required fields
        const requiredFields = [
            'yourName', 'professionalTitle', 'currentLocation', 'careerSummary',
            'contactPhone', 'contactEmail', 'medicalDegree', 'university',
            'specialization', 'experience', 'medicalLicenseNumber',
            'medicalLicenseIssuer', 'jobTitle', 'hospitalInstitution', 'employmentPeriod'
        ];

        const missingFields = requiredFields.filter(field => !bodyData[field]);
        if (missingFields.length > 0) {
            return res.status(400).json({
                message: "Missing required fields",
                fields: missingFields
            });
        }

        // Validate resumeRawUrl (should be a Supabase storage URL)
        if (!resumeRawUrl) {
            return res.status(400).json({
                message: "Resume file URL is required"
            });
        }

        // Verify it's a Supabase URL and not Cloudinary
        if (resumeRawUrl.includes('cloudinary.com')) {
            return res.status(400).json({
                message: "Cloudinary URLs are not allowed. Please use Supabase storage."
            });
        }

        if (!resumeRawUrl.includes('supabase.co')) {
            return res.status(400).json({
                message: "Invalid storage URL. Only Supabase URLs are allowed."
            });
        }


        // Handle certification input
        let certificationInput = [];
        if (certInput) {
            try {
                certificationInput = typeof certInput === 'string'
                    ? JSON.parse(certInput)
                    : certInput;
            } catch (e) {
                certificationInput = [certInput];
            }
        }

        // Create doctor data
        const doctorData = {
            ...bodyData,
            resumeRawUrl, // This should be the Supabase URL
            certificationInput,
            userId // Add userId to the CV data
        };


        // Save to database
        const doctor = new CvDoctorUpdate(doctorData);
        const result = await auditMutation(
            req,
            { action: 'doctor_cv_create', targetId: String(doctor._id) },
            (session) => doctor.save({ session }),
        );


        res.status(201).json({
            message: "Doctor CV added successfully",
            doctorId: result._id,
            resumeRawUrl, // Return the Supabase URL
            data: result
        });

    } catch (error) {
        console.error("Error adding Doctor CV:", error instanceof Error ? error.name : 'unknown error');
        res.status(500).json({
            message: "Failed to add Doctor CV"
        });
    }
};

exports.ReplaceCv = async (req: Request, res: Response) => {
    try {
        const user = signedInUser(req);
        const id = req.params.id;
        const existing = await CvDoctorUpdate.findById(id);

        // If there's a new resume file, the frontend should handle Supabase upload
        // and send the new URL in the request body
        
        const result = await auditMutation(
            req,
            { action: 'doctor_cv_replace', targetId: id },
            (session) => CvDoctorUpdate.findOneAndReplace({ _id: id }, data, { new: true, session }),
        );
        
        if (result) {
            res.status(200).json({
                message: "Doctor CV updated successfully",
                doctorId: result._id,
                data: result
            });
        } else {
            res.status(404).json({
                message: "Doctor CV not found"
            });
        }
        if (!isRecordOwner(existing.userId, user)) {
            return res.status(403).json({
                message: ACCESS_DENIED
            });
        }

        const data = { ...req.body, userId: user.id };
        const result = await CvDoctorUpdate.findOneAndReplace({ _id: id }, data, { new: true });

        res.status(200).json({
            message: "Doctor CV updated successfully",
            doctorId: result?._id,
            data: result
        });
    } catch (error) {
        console.error("Error replacing Doctor CV:", error instanceof Error ? error.name : 'unknown error');
        res.status(500).json({
            message: "Doctor CV not updated"
        });
    }
};

// Get CV data by userId
exports.getCvByUserId = async (req: Request, res: Response) => {
    try {
        const user = signedInUser(req);
        const userId = req.params.userId;

        if (!userId) {
            return res.status(400).json({ message: 'User ID is required' });
        }
        if (!(await canReadUserCv(user, userId))) {
            return res.status(403).json({ message: ACCESS_DENIED });
        }


        const cvData = await CvDoctorUpdate.findOne({
            userId: userId
        }).sort({ createdAt: -1 });

        // If not found by userId, try to find by user's email (fallback for existing records)
        if (!cvData) {
            
            // Get user's email from the user collection
            const User = require('../../models/UserModel').default;
            const user = await User.findById(userId);
            
            if (user && user.email) {
                cvData = await CvDoctorUpdate.findOne({ 
                    contactEmail: user.email 
                }).sort({ createdAt: -1 });
            }
            
            // If still not found, try to find by user's name (another fallback)
            if (!cvData && user && user.name) {
                cvData = await CvDoctorUpdate.findOne({ 
                    yourName: user.name 
                }).sort({ createdAt: -1 });
            }
        }

        if (!cvData) {
            return res.status(404).json({ 
                message: 'No CV found for this user',
                hasCv: false 
            });
        }


        res.status(200).json({
            message: 'CV data retrieved successfully',
            hasCv: true,
            cvData: {
                resumeRawUrl: cvData.resumeRawUrl,
                yourName: cvData.yourName,
                contactEmail: cvData.contactEmail,
                contactPhone: cvData.contactPhone,
                experience: cvData.experience
            }
        });

    } catch (error) {
        console.error("Error getting CV by userId:", error instanceof Error ? error.name : 'unknown error');
        res.status(500).json({
            message: "Failed to get CV data"
        });
    }
};

exports.updateCv = async (req: Request, res: Response) => {
    try {
        const user = signedInUser(req);
        const id = req.params.id;
        const existing = await CvDoctorUpdate.findById(id);

        // If there's a new resume file, the frontend should handle Supabase upload
        // and send the new URL in the request body
        
        const result = await auditMutation(
            req,
            { action: 'doctor_cv_update', targetId: id },
            (session) => CvDoctorUpdate.findByIdAndUpdate(id, data, { new: true, session }),
        );
        
        if (result) {
            res.status(200).json({
                message: "Doctor CV updated successfully",
                doctorId: result._id,
                data: result
            });
        } else {
            res.status(404).json({
                message: "Doctor CV not found"
            });
        }
        if (!isRecordOwner(existing.userId, user)) {
            return res.status(403).json({
                message: ACCESS_DENIED
            });
        }

        const data = { ...req.body };
        delete data.userId;
        delete data._id;

        const result = await CvDoctorUpdate.findByIdAndUpdate(id, data, { new: true });

        res.status(200).json({
            message: "Doctor CV updated successfully",
            doctorId: result?._id,
            data: result
        });
    } catch (error) {
        console.error("Error updating Doctor CV:", error instanceof Error ? error.name : 'unknown error');
        res.status(500).json({
            message: "Doctor CV not updated"
        });
    }
};

exports.deleteCv = async (req: Request, res: Response) => {
    try {
        const user = signedInUser(req);
        const id = req.params.id;

        // First get the CV to verify ownership and extract the file URL for deletion
        const cv = await CvDoctorUpdate.findById(id);

        if (!cv) {
            return res.status(404).json({
                message: "Doctor CV not found"
            });
        }
        if (!isRecordOwner(cv.userId, user)) {
            return res.status(403).json({
                message: ACCESS_DENIED
            });
        }

        // Remove the database record and audit event atomically before deleting its stored file.
        const result = await auditMutation(
            req,
            { action: 'doctor_cv_delete', targetId: id },
            (session) => CvDoctorUpdate.findByIdAndDelete(id, { session }),
        );

        // Extract file path from Supabase URL and delete the file
        if (cv.resumeRawUrl) {
            try {
                // The link was sent by the client, so delete only a file that belongs to this CV's owner
                const filePath = cvPathForOwner(cv.resumeRawUrl, String(cv.userId));
                
                if (filePath) {
                    // Delete the file from Supabase storage
                    const { error: deleteError } = await supabase.storage
                        .from('cvdata')
                        .remove([filePath]);
                    
                    if (deleteError) {
                        console.error("Error deleting file from Supabase:", deleteError instanceof Error ? deleteError.name : 'unknown error');
                    }
                }
            } catch (error) {
                console.error("Error parsing Supabase URL:", error instanceof Error ? error.name : 'unknown error');
            }
        }

        res.status(200).json({
            message: "Doctor CV deleted successfully",
            doctorId: result?._id
        });
        
    } catch (error) {
        console.error("Error deleting Doctor CV:", error instanceof Error ? error.name : 'unknown error');
        res.status(500).json({
            message: "Doctor CV not deleted"
        });
    }
};

export const profile = async (req: Request, res: Response) => {
    try {
        const physician = await CvDoctorUpdate.findById(req.params.id);
        if (!physician) return res.status(404).json({ message: "Not found" });
        res.json(physician);
    } catch (err) {
        res.status(500).json({ message: "Server error" });
    }
};