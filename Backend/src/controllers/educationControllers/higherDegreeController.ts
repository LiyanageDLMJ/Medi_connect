import { Request, Response, NextFunction } from 'express';
import Degree, { IDegree } from '../../models/Degree';
import { parseTuitionFee } from '../../utils/degreeUtils';
import { applyRegexSearch, handleQueryError, parsePagination } from '../../utils/queryGuards';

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

    applyRegexSearch(query, 'degreeName', searchText);
    applyRegexSearch(query, 'institution', institution);
    applyRegexSearch(query, 'duration', duration);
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
    const [total, degrees] = await Promise.all([
      Degree.countDocuments(query),
      Degree.find(query).skip(skip).limit(limit),
    ]);

    res.status(200).json({ degrees, total });
  } catch (error: any) {
    if (handleQueryError(res, error)) return;
    console.error("Error fetching higher degrees:", error instanceof Error ? error.name : 'unknown error');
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
    console.error("Error fetching filter options:", error instanceof Error ? error.name : 'unknown error');
    res.status(500).json({ message: 'Error fetching filter options' });
  }
};