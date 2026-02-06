import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  FindUsersDto,
  UserDetailsDto,
  UsersResponseDto,
  UserDto,
  ReservationDto,
  CreateUserDto,
  FindContactsDto,
} from './dto';

@Injectable()
export class ZendeskUserManagementService {
  constructor(private readonly dataSource: DataSource) {}

  async getUsers(params: FindUsersDto): Promise<UsersResponseDto> {
    const { search, page = 1, limit = 10 } = params;

    const offset = (page - 1) * limit;
    const whereClauses: string[] = [];
    const queryParams: any[] = [];

    // Add search filter if provided
    if (search) {
      const safeSearch = `%${search}%`;
      whereClauses.push(`(r.name LIKE ? OR r.email LIKE ? OR r.phone LIKE ?)`);
      queryParams.push(safeSearch, safeSearch, safeSearch);
    }

    // Construct the WHERE clause
    const whereClause =
      whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

    // Query to get distinct user_ids with pagination
    const userIdsQuery = `
      SELECT DISTINCT r.user_id
      FROM reservations r
      ${whereClause}
      ORDER BY r.user_id ASC
      LIMIT ? OFFSET ?
    `;

    // Query to get total count of distinct users
    const countQuery = `
      SELECT COUNT(DISTINCT r.user_id) as total
      FROM reservations r
      ${whereClause}
    `;

    // Execute both queries in parallel
    const [userIds, totalResult] = await Promise.all([
      this.dataSource.query(userIdsQuery, [
        ...queryParams,
        parseInt(limit.toString()),
        parseInt(offset.toString()),
      ]),
      this.dataSource.query(countQuery, queryParams),
    ]);

    const total = parseInt(totalResult[0].total);
    const totalPages = Math.ceil(total / limit);

    // For each user_id, get all their reservations to build the combined user data
    const transformedUsers: UserDto[] = await Promise.all(
      userIds.map(async (userIdObj) => {
        const userId = userIdObj.user_id;

        // Get all reservations for this user
        const reservationsQuery = `
          SELECT r.name, r.email, r.phone, pr.date_created
          FROM reservations r
          LEFT JOIN perm_res pr ON r.reservation_id = pr.reservation_id
          WHERE r.user_id = ?
        `;

        const reservations = await this.dataSource.query(reservationsQuery, [
          userId,
        ]);

        // Get unique names from all reservations (case-insensitive)
        const namesArray = reservations.map((r) => r.name).filter(Boolean);
        const uniqueNames = [];

        // Case-insensitive uniqueness check
        namesArray.forEach((name) => {
          const nameExists = uniqueNames.some(
            (existingName) => existingName.toLowerCase() === name.toLowerCase(),
          );
          if (!nameExists) {
            uniqueNames.push(name);
          }
        });

        const combinedName = uniqueNames.join(' & ');

        // Get unique emails and phones
        const uniqueEmails = [
          ...new Set(reservations.map((r) => r.email).filter(Boolean)),
        ];
        const uniquePhones = [
          ...new Set(reservations.map((r) => r.phone).filter(Boolean)),
        ];

        // Use the earliest created_at date available
        const earliestCreatedAt = reservations.reduce((earliest, current) => {
          if (
            !earliest ||
            (current.date_created &&
              new Date(current.date_created) < new Date(earliest))
          ) {
            return current.date_created;
          }
          return earliest;
        }, null);

        return {
          id: userId,
          name: combinedName,
          email: uniqueEmails.length > 0 ? uniqueEmails[0] : '',
          phone: uniquePhones.length > 0 ? uniquePhones[0] : '',
          created_at: earliestCreatedAt || new Date(),
          contact_info_ids: await this.getContactIds(userId),
        } as UserDto;
      }),
    );

    return {
      data: transformedUsers,
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }

  async getUserDetails(userId: string): Promise<UserDetailsDto> {
    // Query to get user's reservations
    const reservationsQuery = `
      SELECT r.*, l.listing_name, l.nickname, l.city, pr.date_created, b.building_name
      FROM reservations r
      LEFT JOIN multiunit_attributes l ON r.multiunit_id = l.multiunit_id
      LEFT JOIN buildings b ON b.building_name = l.multi_building
      LEFT JOIN perm_res pr ON r.reservation_id = pr.reservation_id
      WHERE r.user_id = ?
      ORDER BY r.date_from DESC
    `;

    const reservations = await this.dataSource.query(reservationsQuery, [
      userId,
    ]);

    if (!reservations || reservations.length === 0) {
      throw new NotFoundException(`User with ID ${userId} not found`);
    }

    // Get unique names from all reservations (case-insensitive)
    const namesArray = reservations.map((r) => r.name).filter(Boolean);
    const uniqueNames = [];

    // Case-insensitive uniqueness check
    namesArray.forEach((name) => {
      const nameExists = uniqueNames.some(
        (existingName) => existingName.toLowerCase() === name.toLowerCase(),
      );
      if (!nameExists) {
        uniqueNames.push(name);
      }
    });

    const combinedName = uniqueNames.join(' & ');

    // Get unique emails from all reservations
    const uniqueEmails = [
      ...new Set(reservations.map((r) => r.email).filter(Boolean)),
    ];

    // Get unique phone numbers from all reservations
    const uniquePhones = [
      ...new Set(reservations.map((r) => r.phone).filter(Boolean)),
    ];

    // Use the earliest created_at date available
    const earliestCreatedAt = reservations.reduce((earliest, current) => {
      if (
        !earliest ||
        (current.date_created &&
          new Date(current.date_created) < new Date(earliest))
      ) {
        return current.date_created;
      }
      return earliest;
    }, null);

    // Transform user data to match UserDto
    const transformedUser: UserDto = {
      id: userId,
      name: combinedName,
      email: uniqueEmails.length > 0 ? (uniqueEmails[0] as string) : '',
      phone: uniquePhones.length > 0 ? (uniquePhones[0] as string) : '',
      created_at: earliestCreatedAt || new Date(),
      contact_info_ids: await this.getContactIds(userId),
    };

    // Transform reservations data to match ReservationDto
    const transformedReservations: ReservationDto[] = reservations.map(
      (reservation) => ({
        id: reservation.reservation_id,
        listing_name: reservation.listing_name || 'Unknown',
        nickname: reservation.nickname,
        city: reservation.city,
        date_from: reservation.date_from,
        date_to: reservation.date_to,
        status: reservation.reservation_status,
        channel_name: reservation.channel_name,
      }),
    );

    return {
      user: transformedUser,
      reservations: transformedReservations,
    };
  }

  private async getContactIds(userId: string): Promise<number[]> {
    const row = await this.dataSource.query(
      `SELECT contact_info_ids FROM users WHERE user_id = ?`,
      [userId],
    );
    if (!row || row.length === 0 || !row[0].contact_info_ids) return [];
    try {
      return JSON.parse(row[0].contact_info_ids) || [];
    } catch {
      return [];
    }
  }

  async getContactOptions(params: FindContactsDto): Promise<any[]> {
    const {
      search,
      limit = 20,
      user_id,
      reservation_id,
      type,
      subtype,
    } = params;
    const where: string[] = [];
    const args: any[] = [];

    if (search) {
      // Search against value and notes since contact_info has value/notes fields
      where.push(`(ci.value LIKE ? OR ci.contact_notes LIKE ?)`);
      const s = `%${search}%`;
      args.push(s, s);
    }
    if (user_id) {
      where.push(`ci.user_id = ?`);
      args.push(user_id);
    }
    if (reservation_id) {
      where.push(`ci.reservation_id = ?`);
      args.push(reservation_id);
    }
    if (type) {
      where.push(`ci.type = ?`);
      args.push(type);
    }
    if (subtype) {
      where.push(`ci.subtype = ?`);
      args.push(subtype);
    }

    const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const query = `
      SELECT ci.id, ci.user_id, ci.reservation_id, ci.type, ci.subtype, ci.value, ci.preferred, ci.zendesk_user_id, ci.contact_notes
      FROM contact_info ci
      ${whereClause}
      ORDER BY ci.id DESC
      LIMIT ?
    `;
    return this.dataSource.query(query, [...args, Number(limit)]);
  }

  async linkContact(
    userId: string,
    contactId: number,
  ): Promise<UserDetailsDto> {
    if (!Number.isFinite(contactId)) {
      throw new BadRequestException('contactId must be a number');
    }

    // Ensure user row exists
    const existing = await this.dataSource.query(
      `SELECT * FROM users WHERE user_id = ?`,
      [userId],
    );
    if (!existing || existing.length === 0) {
      await this.dataSource.query(
        `INSERT INTO users (user_id, contact_info_ids) VALUES (?, JSON_ARRAY(?))`,
        [userId, contactId],
      );
    } else {
      const current = existing[0]?.contact_info_ids
        ? (() => {
            try {
              return JSON.parse(existing[0].contact_info_ids);
            } catch {
              return [];
            }
          })()
        : [];
      const merged = Array.from(new Set<number>([...current, contactId]));
      await this.dataSource.query(
        `UPDATE users SET contact_info_ids = ? WHERE user_id = ?`,
        [JSON.stringify(merged), userId],
      );
    }

    return this.getUserDetails(userId);
  }

  async createUser(payload: CreateUserDto): Promise<UserDetailsDto> {
    const {
      user_id,
      user_notes,
      contact_info_ids,
      is_banned,
      is_friends_family,
      sms_opt_out_user,
    } = payload;

    if (!user_id) {
      throw new BadRequestException('user_id is required');
    }

    // Ensure users row exists or create
    const existingUser = await this.dataSource.query(
      `SELECT * FROM users WHERE user_id = ?`,
      [user_id],
    );
    if (existingUser && existingUser.length > 0) {
      // Merge and deduplicate contact ids in application layer
      const current = existingUser[0]?.contact_info_ids
        ? (() => {
            try {
              return JSON.parse(existingUser[0].contact_info_ids);
            } catch {
              return [];
            }
          })()
        : [];
      const incoming = (contact_info_ids || [])
        .map(Number)
        .filter((v) => Number.isFinite(v));
      const mergedSet = Array.from(new Set<number>([...current, ...incoming]));
      await this.dataSource.query(
        `UPDATE users SET 
          user_notes = IFNULL(?, user_notes),
          is_banned = IFNULL(?, is_banned),
          is_friends_family = IFNULL(?, is_friends_family),
          sms_opt_out_user = IFNULL(?, sms_opt_out_user),
          contact_info_ids = ?
        WHERE user_id = ?`,
        [
          user_notes ?? null,
          is_banned ?? null,
          is_friends_family ?? null,
          sms_opt_out_user ?? null,
          JSON.stringify(mergedSet),
          user_id,
        ],
      );
    } else {
      // Insert
      await this.dataSource.query(
        `INSERT INTO users (user_id, user_notes, is_banned, is_friends_family, sms_opt_out_user, contact_info_ids)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          user_id,
          user_notes ?? null,
          is_banned ?? false,
          is_friends_family ?? false,
          sms_opt_out_user ?? false,
          JSON.stringify((contact_info_ids || []).map(Number)),
        ],
      );
    }

    // Return the unified DTO similar to getUserDetails, but with contact_info_ids
    const reservationsQuery = `
      SELECT r.*, l.listing_name, l.nickname, l.city, pr.date_created
      FROM reservations r
      LEFT JOIN multiunit_attributes l ON r.multiunit_id = l.multiunit_id
      LEFT JOIN perm_res pr ON r.reservation_id = pr.reservation_id
      WHERE r.user_id = ?
      ORDER BY r.date_from DESC
    `;
    const reservations = await this.dataSource.query(reservationsQuery, [
      user_id,
    ]);

    const namesArray = reservations.map((r) => r.name).filter(Boolean);
    const uniqueNames: string[] = [];
    namesArray.forEach((name) => {
      const exists = uniqueNames.some(
        (n) => n.toLowerCase() === name.toLowerCase(),
      );
      if (!exists) uniqueNames.push(name);
    });
    const combinedName = uniqueNames.join(' & ');
    const uniqueEmails = [
      ...new Set(reservations.map((r) => r.email).filter(Boolean)),
    ];
    const uniquePhones = [
      ...new Set(reservations.map((r) => r.phone).filter(Boolean)),
    ];
    const earliestCreatedAt = reservations.reduce((earliest, current) => {
      if (
        !earliest ||
        (current.date_created &&
          new Date(current.date_created) < new Date(earliest))
      ) {
        return current.date_created;
      }
      return earliest;
    }, null);

    // Read back contact_info_ids
    const userRow = await this.dataSource.query(
      `SELECT contact_info_ids FROM users WHERE user_id = ?`,
      [user_id],
    );
    const contacts = userRow?.[0]?.contact_info_ids
      ? JSON.parse(userRow[0].contact_info_ids)
      : [];

    const transformedUser: UserDto = {
      id: user_id,
      name: combinedName,
      email: uniqueEmails[0] || '',
      phone: uniquePhones[0] || '',
      created_at: earliestCreatedAt || new Date(),
      contact_info_ids: contacts || [],
    } as any;

    const transformedReservations: ReservationDto[] = reservations.map(
      (reservation: any) => ({
        id: reservation.reservation_id,
        listing_name: reservation.listing_name || 'Unknown',
        nickname: reservation.nickname,
        city: reservation.city,
        date_from: reservation.date_from,
        date_to: reservation.date_to,
        status: reservation.reservation_status,
        channel_name: reservation.channel_name,
      }),
    );

    return {
      user: transformedUser,
      reservations: transformedReservations,
    };
  }
}
