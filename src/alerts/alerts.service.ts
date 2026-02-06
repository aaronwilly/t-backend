import {
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, PipelineStage } from 'mongoose';
import { Alert, AlertDocument } from './schemas/alert.schema';
import { AlertLog, AlertLogDocument } from './schemas/alert-log.schema';
import {
  CreateAlertDto,
  UpdateAlertDto,
  ResolveAlertLogDto,
  FindAllAlertsDto,
  FindAllLogsDto,
} from './dto/alerts.dto';
import { UsersService } from 'src/users/users.service';

@Injectable()
export class AlertsService {
  constructor(
    @InjectModel(Alert.name, 'listings')
    private readonly alertModel: Model<AlertDocument>,
    @InjectModel(AlertLog.name, 'listings')
    private readonly logModel: Model<AlertLogDocument>,
    @Inject(forwardRef(() => UsersService))
    private userService: UsersService,
  ) {}

  async create(email: string, dto: CreateAlertDto) {
    const user = await this.userService.findUserByEmail({
      email,
    });
    const owner = user._id;

    // Map the DTO fields to schema fields
    const alertData = {
      ...dto,
      owner,
    };

    return this.alertModel.create(alertData);
  }

  async findAll(email: string, dto: FindAllAlertsDto) {
    const user = await this.userService.findUserByEmail({
      email,
    });
    const owner = user._id;
    const { pageIndex = 0, pageSize = 10, search } = dto;

    const filter: any = { owner };

    if (search && search.trim()) {
      filter.$or = [
        { alertType: { $regex: search, $options: 'i' } },
        { frequency: { $regex: search, $options: 'i' } },
        { properties: { $in: [new RegExp(search, 'i')] } },
      ];
    }

    // Get total count with filters
    const totalCount = await this.alertModel.countDocuments(filter);

    // Get paginated data
    const alerts = await this.alertModel
      .find(filter)
      .skip(pageIndex * pageSize)
      .limit(pageSize)
      .sort({ createdAt: -1 })
      .lean();

    // Calculate pagination metadata
    const totalPages = Math.ceil(totalCount / pageSize);
    const hasNextPage = pageIndex < totalPages - 1;
    const hasPreviousPage = pageIndex > 0;

    return {
      data: alerts,
      totalCount,
      pageIndex,
      pageSize,
      totalPages,
      hasNextPage,
      hasPreviousPage,
    };
  }

  async update(id: string, dto: UpdateAlertDto) {
    const updateData = { ...dto };

    return this.alertModel
      .findByIdAndUpdate(id, updateData, { new: true })
      .lean();
  }

  async remove(id: string) {
    await this.alertModel.findByIdAndDelete(id);
    return { deleted: true };
  }

  async findLogs(email: string, filters?: FindAllLogsDto) {
    const user = await this.userService.findUserByEmail({ email });
    const ownerId = user._id;

    const pageSize = Math.min(Number(filters?.pageSize ?? 50), 200);
    const page = Math.max(Number(filters?.pageIndex ?? 1), 1);
    const skip = (page - 1) * pageSize;

    const matchLogs: Record<string, any> = {};
    if (filters?.status && filters.status !== 'all')
      matchLogs.status = filters.status;
    if (filters?.filter && filters.filter !== 'all')
      matchLogs.status = filters.filter;

    const pipeline: PipelineStage[] = [
      Object.keys(matchLogs).length ? { $match: matchLogs } : { $match: {} },

      { $sort: { createdAt: -1 } },
      {
        $lookup: {
          from: 'alerts',
          let: { aid: '$alertId', ownerId: ownerId },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ['$_id', '$$aid'] },
                    { $eq: ['$owner', '$$ownerId'] },
                  ],
                },
              },
            },
            { $project: { owner: 1, alertType: 1 } },
          ],
          as: 'alertDetails',
        },
      },
      { $unwind: { path: '$alertDetails', preserveNullAndEmptyArrays: false } },

      ...(filters?.alertType?.length > 0
        ? [{ $match: { 'alertDetails.alertType': { $in: filters.alertType } } }]
        : [{ $match: { 'alertDetails.alertType': { $exists: true } } }]),

      {
        $lookup: {
          from: 'listings',
          localField: 'propertyId',
          foreignField: 'externalListingId',
          as: 'propertyDetails',
          pipeline: [{ $project: { name: 1 } }],
        },
      },
      { $skip: skip },
      { $limit: pageSize },
      {
        $unwind: { path: '$propertyDetails', preserveNullAndEmptyArrays: true },
      },
      {
        $project: {
          alertOwner: '$alertDetails.owner',
          alertId: '$alertDetails._id',
          alertType: '$alertDetails.alertType',
          propertyName: '$propertyDetails.name',
          createdAt: 1,
          propertyId: 1,
          status: 1,
          actualValue: 1,
          expectedValue: 1,
          delta: 1,
          errorMessage: 1,
          isResolved: 1,
          resolvedAt: 1,
          resolutionNote: 1,
          updatedAt: 1,
        },
      },
    ];

    return this.logModel.aggregate(pipeline).option({ allowDiskUse: true });
  }
  async resolveLog(id: string, dto: ResolveAlertLogDto) {
    const log = await this.logModel.findById(id).lean();
    if (!log) throw new NotFoundException('Log not found');

    log.resolvedAt = new Date();
    log.resolutionNote = dto.note;
    log.isResolved = true;
    await log.save();
    return log.toObject();
  }

  async alertTypeFilterOptions(email: string) {
    const user = await this.userService.findUserByEmail({
      email,
    });
    const owner = user._id;

    const alertTypes = await this.alertModel.distinct('alertType', {
      owner: owner,
    });

    return alertTypes;
  }
}
