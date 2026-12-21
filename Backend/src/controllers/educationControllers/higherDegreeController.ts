import { Request, Response, NextFunction } from 'express';
import Degree, { IDegree } from '../../models/Degree';
import { parseTuitionFee } from '../../utils/degreeUtils';
import { HttpError } from '../../utils/httpError';
import { parsePagination, parseSearchTerm } from '../../utils/queryGuards';

type AsyncRequestHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

export const getAllHigherDegrees: AsyncRequestHandler = async (req, res, next) => {
  try {
    const {
      searchText = '',
      institution = '',
      duration = '',
      mode = '',
      tuitionFee = '',
    } = req.query;

    const query: any = {};

    const safeSearchText = parseSearchTerm(searchText);
    if (safeSearchText) {
      query.degreeName = { $regex: safeSearchText, $options: 'i' };
    }
    const safeInstitution = parseSearchTerm(institution);
    if (safeInstitution) {
      query.institution = { $regex: safeInstitution, $options: 'i' };
    }
    const safeDuration = parseSearchTerm(duration);
    if (safeDuration) {
      query.duration = { $regex: safeDuration, $options: 'i' };
    }
    if (mode) {
      query.mode = mode;
    }

    if (tuitionFee) {
      const degrees = await Degree.find().select('_id tuitionFee').lean();
      query._id = {
        $in: degrees
          .filter((degree) => {
            const feeValue = parseTuitionFee(degree.tuitionFee);
            if (tuitionFee === 'Below 10,000') return feeValue <= 10000;
            if (tuitionFee === '10,000-30,000') return feeValue > 10000 && feeValue <= 30000;
            if (tuitionFee === 'Above 30,000') return feeValue > 30000;
            return true;
          })
          .map((degree) => degree._id),
      };
    }

    const { skip, limit } = parsePagination(req.query as Record<string, unknown>);
    const total = await Degree.countDocuments(query);
    const degrees = await Degree.find(query).skip(skip).limit(limit);

    res.status(200).json({
      degrees,
      total,
    });
  } catch (error: any) {
    if (error instanceof HttpError) {
      res.status(error.status).json({ message: error.message });
      return;
    }
    console.error("Error fetching higher degrees:", error);
    res.status(500).json({ message: 'Error fetching higher degrees' });
  }
};

export const getFilterOptions: AsyncRequestHandler = async (req, res, next) => {
  try {
    const durations = await Degree.distinct('duration');
    const modes = await Degree.distinct('mode');
    res.status(200).json({
      durations: durations.filter((duration: string) => duration),
      modes: modes.filter((mode: string) => mode),
    });
  } catch (error: any) {
    console.error("Error fetching filter options:", error);
    res.status(500).json({ message: 'Error fetching filter options' });
  }
};