import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class ZendeskReservationAddonsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  // --------- Addons (catalog) ---------
  async listAddons(params: { search?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(params.limit) || 20));
    const offset = (page - 1) * limit;
    console.log('gettign callefd');
    const where: string[] = [];
    const qParams: any[] = [];
    if (params.search) {
      where.push('name LIKE ?');
      qParams.push(`%${params.search}%`);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.dataSource.query(
      `SELECT idaddons AS id, name, price_per_day, price_flat, price_increase FROM addons ${whereSql} ORDER BY name ASC LIMIT ? OFFSET ?`,
      [...qParams, limit, offset],
    );
    const totalRows = await this.dataSource.query(
      `SELECT COUNT(*) as total FROM addons ${whereSql}`,
      qParams,
    );
    return {
      data: rows,
      total: Number(totalRows?.[0]?.total || 0),
      page,
      limit,
    };
  }

  async createAddon(body: {
    name: string;
    price_per_day?: number;
    price_flat?: number;
    price_increase?: number;
  }) {
    const name = (body?.name || '').toString().trim();
    if (!name) throw new BadRequestException('name is required');
    const fields: string[] = ['name'];
    const placeholders: string[] = ['?'];
    const params: any[] = [name];
    const maybe = (col: string, val: any) => {
      if (val !== undefined && val !== null && val !== '') {
        fields.push(col);
        placeholders.push('?');
        params.push(val);
      }
    };
    maybe('price_per_day', Number(body.price_per_day));
    maybe('price_flat', Number(body.price_flat));
    maybe('price_increase', Number(body.price_increase));
    await this.dataSource.query(
      `INSERT INTO addons (${fields.join(',')}) VALUES (${placeholders.join(',')})`,
      params,
    );
    const created = await this.dataSource.query(
      `SELECT idaddons AS id, name, price_per_day, price_flat, price_increase FROM addons WHERE name = ? ORDER BY idaddons DESC LIMIT 1`,
      [name],
    );
    return (
      created?.[0] || {
        id: null,
        name,
        price_per_day: null,
        price_flat: null,
        price_increase: null,
      }
    );
  }

  async updateAddon(
    id: number,
    body: {
      name?: string;
      price_per_day?: number;
      price_flat?: number;
      price_increase?: number;
    },
  ) {
    if (!id) throw new BadRequestException('invalid id');
    const updates: string[] = [];
    const params: any[] = [];
    if (body?.name !== undefined) {
      updates.push('name = ?');
      params.push((body.name || '').toString());
    }
    if (body?.price_per_day !== undefined) {
      updates.push('price_per_day = ?');
      params.push(Number(body.price_per_day));
    }
    if (body?.price_flat !== undefined) {
      updates.push('price_flat = ?');
      params.push(Number(body.price_flat));
    }
    if (body?.price_increase !== undefined) {
      updates.push('price_increase = ?');
      params.push(Number(body.price_increase));
    }
    if (!updates.length) throw new BadRequestException('no fields to update');
    params.push(id);
    await this.dataSource.query(
      `UPDATE addons SET ${updates.join(', ')} WHERE idaddons = ?`,
      params,
    );
    const row = await this.dataSource.query(
      `SELECT idaddons AS id, name, price_per_day, price_flat, price_increase FROM addons WHERE idaddons = ?`,
      [id],
    );
    if (!row?.length) throw new NotFoundException('addon not found');
    return row[0];
  }

  async deleteAddon(id: number) {
    if (!id) throw new BadRequestException('invalid id');
    const [{ cnt = 0 } = { cnt: 0 }] = await this.dataSource.query(
      `SELECT COUNT(*) AS cnt FROM reservations_addons WHERE service_id = ?`,
      [id],
    );
    if (Number(cnt) > 0) {
      throw new BadRequestException(
        'Cannot delete addon in use by reservations',
      );
    }
    await this.dataSource.query(`DELETE FROM addons WHERE idaddons = ?`, [id]);
    return { success: true };
  }

  // --------- Reservation Addons ---------
  async listReservationAddons(reservationId: string) {
    const rows = await this.dataSource.query(
      `SELECT 
         ra.id,
         ra.reservation_id,
         ra.service_id AS addon_id,
         a.name AS addon_name,
         ra.cost,
         ra.charged,
         ra.owed,
         ra.due_date,
         ra.service_details
       FROM reservations_addons ra
       LEFT JOIN addons a ON ra.service_id = a.idaddons
       WHERE ra.reservation_id = ?
       ORDER BY ra.due_date DESC, ra.id DESC`,
      [reservationId],
    );
    const totals = rows.reduce(
      (acc: any, r: any) => {
        acc.total_cost += Number(r.cost || 0);
        acc.total_charged += Number(r.charged || 0);
        acc.total_owed += Number(r.owed || 0);
        return acc;
      },
      { total_cost: 0, total_charged: 0, total_owed: 0 },
    );
    return { items: rows, totals };
  }

  async addReservationAddon(
    reservationIdd: string,
    body: {
      addon_id: number; // addons.idaddons
      cost?: number;
      charged?: number;
      owed?: number;
      due_date?: string; // YYYY-MM-DD
      service_details?: string;
      reservation_id: string;
    },
    userEmail?: string,
  ) {
    const addonId = Number(body?.addon_id);
    const reservationId = Number(body?.reservation_id);
    if (!reservationId || !addonId)
      throw new BadRequestException('reservationId and addon_id required');

    // Get addon name for logging
    const addonInfo = await this.dataSource.query(
      `SELECT name FROM addons WHERE idaddons = ?`,
      [addonId],
    );
    const addonName = addonInfo?.[0]?.name || `Addon #${addonId}`;

    const fields: string[] = ['reservation_id', 'service_id'];
    const placeholders: string[] = ['?', '?'];
    const params: any[] = [reservationId, addonId];

    const maybePush = (col: string, val: any) => {
      if (val !== undefined && val !== null) {
        fields.push(col);
        placeholders.push('?');
        params.push(val);
      }
    };

    maybePush('cost', Number(body.cost));
    maybePush('charged', Number(body.charged));
    if (body.due_date) maybePush('due_date', body.due_date);
    if (body.service_details !== undefined)
      maybePush('service_details', body.service_details);

    const sql = `INSERT INTO reservations_addons (${fields.join(',')}) VALUES (${placeholders.join(',')})`;
    const result = await this.dataSource.query(sql, params);

    // Log the addon assignment
    try {
      await this.dataSource.query(
        `INSERT INTO logs (key_type, \`key\`, log_type, data, date) VALUES (?, ?, ?, ?, ?)`,
        [
          'reservation_addon',
          reservationId.toString(),
          'addon_assigned',
          JSON.stringify({
            reservation_id: reservationId,
            addon_id: addonId,
            addon_name: addonName,
            reservation_addon_id: result.insertId,
            cost: body.cost,
            charged: body.charged,
            due_date: body.due_date,
            service_details: body.service_details,
            assigned_by: userEmail || 'system',
            timestamp: new Date().toISOString(),
          }),
          new Date(),
        ],
      );
    } catch (error) {
      console.error('Failed to log addon assignment:', error);
    }

    const row = await this.dataSource.query(
      `SELECT ra.id, ra.reservation_id, ra.service_id AS addon_id, a.name AS addon_name, ra.cost, ra.charged, ra.owed, ra.due_date, ra.service_details
       FROM reservations_addons ra LEFT JOIN addons a ON ra.service_id = a.idaddons WHERE ra.id = ?`,
      [result.insertId],
    );
    return row?.[0] || { id: result.insertId };
  }

  async updateReservationAddon(
    reservationId: string,
    id: number,
    body: {
      cost?: number;
      charged?: number;
      owed?: number;
      due_date?: string;
      service_details?: string;
      reservation_id: string;
    },
    userEmail?: string,
  ) {
    if (!reservationId || !id) throw new BadRequestException('invalid input');

    // Get old values for logging
    const oldRecord = await this.dataSource.query(
      `SELECT ra.id, ra.reservation_id, ra.service_id AS addon_id, a.name AS addon_name, ra.cost, ra.charged, ra.owed, ra.due_date, ra.service_details
       FROM reservations_addons ra LEFT JOIN addons a ON ra.service_id = a.idaddons WHERE ra.id = ? AND ra.reservation_id = ?`,
      [id, body.reservation_id],
    );

    if (!oldRecord?.length) {
      throw new NotFoundException('reservation addon not found');
    }

    const old = oldRecord[0];
    const addonName = old.addon_name || `Addon #${old.addon_id}`;

    const updates: string[] = [];
    const params: any[] = [];
    const changes: any = {};

    const maybeUpdate = (
      col: string,
      val: any,
      oldVal: any,
      displayName: string,
    ) => {
      if (val !== undefined && val !== oldVal) {
        updates.push(`${col} = ?`);
        params.push(val);
        changes[displayName] = { old: oldVal, new: val };
      }
    };

    maybeUpdate('cost', Number(body.cost), Number(old.cost), 'cost');
    maybeUpdate(
      'charged',
      Number(body.charged),
      Number(old.charged),
      'charged',
    );
    if (body.due_date !== undefined)
      maybeUpdate('due_date', body.due_date, old.due_date, 'due_date');
    if (body.service_details !== undefined)
      maybeUpdate(
        'service_details',
        body.service_details,
        old.service_details,
        'service_details',
      );

    if (!updates.length) throw new BadRequestException('no fields to update');

    params.push(id, body.reservation_id);
    await this.dataSource.query(
      `UPDATE reservations_addons SET ${updates.join(', ')} WHERE id = ? AND reservation_id = ?`,
      params,
    );

    // Log the update - use body.reservation_id as it contains the actual reservation ID
    try {
      await this.dataSource.query(
        `INSERT INTO logs (key_type, \`key\`, log_type, data, date) VALUES (?, ?, ?, ?, ?)`,
        [
          'reservation_addon',
          body.reservation_id.toString(),
          'addon_updated',
          JSON.stringify({
            reservation_id: body.reservation_id,
            addon_id: old.addon_id,
            addon_name: addonName,
            reservation_addon_id: id,
            changes: changes,
            updated_by: userEmail || 'system',
            timestamp: new Date().toISOString(),
          }),
          new Date(),
        ],
      );
    } catch (error) {
      console.error('Failed to log addon update:', error);
    }

    const row = await this.dataSource.query(
      `SELECT ra.id, ra.reservation_id, ra.service_id AS addon_id, a.name AS addon_name, ra.cost, ra.charged, ra.owed, ra.due_date, ra.service_details
       FROM reservations_addons ra LEFT JOIN addons a ON ra.service_id = a.idaddons WHERE ra.id = ? AND ra.reservation_id = ?`,
      [id, body.reservation_id],
    );
    if (!row?.length)
      throw new NotFoundException('reservation addon not found');
    return row[0];
  }

  async deleteReservationAddon(
    reservationId: string,
    id: number,
    userEmail?: string,
  ) {
    if (!reservationId || !id) throw new BadRequestException('invalid input');

    // Get addon info before deletion for logging
    const addonInfo = await this.dataSource.query(
      `SELECT ra.id, ra.reservation_id, ra.service_id AS addon_id, a.name AS addon_name, ra.cost, ra.charged, ra.owed, ra.due_date, ra.service_details
       FROM reservations_addons ra LEFT JOIN addons a ON ra.service_id = a.idaddons WHERE ra.id = ? AND ra.reservation_id = ?`,
      [id, reservationId],
    );

    if (!addonInfo?.length) {
      throw new NotFoundException('reservation addon not found');
    }

    const addon = addonInfo[0];
    const addonName = addon.addon_name || `Addon #${addon.addon_id}`;

    await this.dataSource.query(
      `DELETE FROM reservations_addons WHERE id = ? AND reservation_id = ?`,
      [id, reservationId],
    );

    // Log the deletion
    try {
      await this.dataSource.query(
        `INSERT INTO logs (key_type, \`key\`, log_type, data, date) VALUES (?, ?, ?, ?, ?)`,
        [
          'reservation_addon',
          reservationId.toString(),
          'addon_deleted',
          JSON.stringify({
            reservation_id: reservationId,
            addon_id: addon.addon_id,
            addon_name: addonName,
            reservation_addon_id: id,
            deleted_addon_details: {
              cost: addon.cost,
              charged: addon.charged,
              owed: addon.owed,
              due_date: addon.due_date,
              service_details: addon.service_details,
            },
            deleted_by: userEmail || 'system',
            timestamp: new Date().toISOString(),
          }),
          new Date(),
        ],
      );
    } catch (error) {
      console.error('Failed to log addon deletion:', error);
    }

    return { success: true };
  }

  async markReservationAddonPaid(reservationId: string, id: number) {
    if (!reservationId || !id) throw new BadRequestException('invalid input');
    await this.dataSource.query(
      `UPDATE reservations_addons SET charged = COALESCE(cost, 0) WHERE id = ? AND reservation_id = ?`,
      [id, reservationId],
    );
    const row = await this.dataSource.query(
      `SELECT ra.id, ra.reservation_id, ra.service_id AS addon_id, a.name AS addon_name, ra.cost, ra.charged, ra.owed, ra.due_date, ra.service_details
       FROM reservations_addons ra LEFT JOIN addons a ON ra.service_id = a.idaddons WHERE ra.id = ? AND ra.reservation_id = ?`,
      [id, reservationId],
    );
    if (!row?.length)
      throw new NotFoundException('reservation addon not found');
    return row[0];
  }

  // --------- Global assignments listing/search (for dashboard) ---------
  async listAssignments(params: {
    search?: string;
    payment_status?:
      | 'all'
      | 'fully_paid'
      | 'not_fully_paid'
      | 'positive_balance'
      | 'negative_balance';
    property?: string;
    guest_name?: string;
    date_from_start?: string;
    date_from_end?: string;
    date_to_start?: string;
    date_to_end?: string;
    due_date_start?: string;
    due_date_end?: string;
    sort_by?: 'due_date' | 'created_date' | 'cost' | 'owed' | 'guest_name';
    sort_order?: 'ASC' | 'DESC';
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(params.limit) || 20));
    const offset = (page - 1) * limit;

    const where: string[] = [];
    const qParams: any[] = [];

    // Search filter (reservation ID, addon name, service details, guest name)
    if (params.search) {
      where.push(
        `(ra.reservation_id LIKE ? OR a.name LIKE ? OR ra.service_details LIKE ? OR CONCAT(r.name, ' ', r.sur_name) LIKE ?)`,
      );
      const searchTerm = `%${params.search}%`;
      qParams.push(searchTerm, searchTerm, searchTerm, searchTerm);
    }

    // Payment status filter
    if (params.payment_status && params.payment_status !== 'all') {
      switch (params.payment_status) {
        case 'fully_paid':
          where.push(`COALESCE(ra.owed, 0) = 0`);
          break;
        case 'not_fully_paid':
          where.push(`COALESCE(ra.owed, 0) != 0`);
          break;
        case 'positive_balance':
          where.push(`COALESCE(ra.owed, 0) > 0`);
          break;
        case 'negative_balance':
          where.push(`COALESCE(ra.owed, 0) < 0`);
          break;
      }
    }

    // Property filter
    if (params.property) {
      where.push(`r.property_id LIKE ?`);
      qParams.push(`%${params.property}%`);
    }

    // Guest name filter
    if (params.guest_name) {
      where.push(`CONCAT(r.name, ' ', r.sur_name) LIKE ?`);
      qParams.push(`%${params.guest_name}%`);
    }

    // Date range filters
    if (params.date_from_start) {
      where.push(`r.date_from >= ?`);
      qParams.push(params.date_from_start);
    }

    if (params.date_from_end) {
      where.push(`r.date_from <= ?`);
      qParams.push(params.date_from_end);
    }

    if (params.date_to_start) {
      where.push(`r.date_to >= ?`);
      qParams.push(params.date_to_start);
    }

    if (params.date_to_end) {
      where.push(`r.date_to <= ?`);
      qParams.push(params.date_to_end);
    }

    if (params.due_date_start) {
      where.push(`ra.due_date >= ?`);
      qParams.push(params.due_date_start);
    }

    if (params.due_date_end) {
      where.push(`ra.due_date <= ?`);
      qParams.push(params.due_date_end);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    // Build ORDER BY clause
    let orderBy = 'ra.id DESC'; // Default
    const sortOrder = params.sort_order === 'ASC' ? 'ASC' : 'DESC';

    switch (params.sort_by) {
      case 'due_date':
        orderBy = `ra.due_date ${sortOrder}, ra.id ${sortOrder}`;
        break;
      case 'created_date':
        orderBy = `ra.id ${sortOrder}`;
        break;
      case 'cost':
        orderBy = `ra.cost ${sortOrder}, ra.id ${sortOrder}`;
        break;
      case 'owed':
        orderBy = `ra.owed ${sortOrder}, ra.id ${sortOrder}`;
        break;
      case 'guest_name':
        orderBy = `r.name ${sortOrder}, r.sur_name ${sortOrder}, ra.id ${sortOrder}`;
        break;
      default:
        orderBy = `ra.due_date DESC, ra.id DESC`;
    }

    const rows = await this.dataSource.query(
      `SELECT 
        ra.id,
        ra.reservation_id,
        ra.service_id AS addon_id,
        a.name AS addon_name,
        ra.cost, 
        ra.charged, 
        ra.owed, 
        ra.due_date, 
        ra.service_details,
        r.name, 
        r.sur_name, 
        r.date_from, 
        r.date_to,
        r.property_id
       FROM reservations_addons ra
       LEFT JOIN addons a ON ra.service_id = a.idaddons
       LEFT JOIN reservations r ON ra.reservation_id = r.reservation_id
       ${whereSql}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [...qParams, limit, offset],
    );

    const withStatus = rows.map((r: any) => {
      const owed = Number(r.owed || 0);
      const charged = Number(r.charged || 0);
      let payment_state: 'paid' | 'pending' | 'partial' = 'paid';

      if (owed === 0) {
        payment_state = 'paid';
      } else if (charged > 0 && owed !== 0) {
        payment_state = 'partial';
      } else {
        payment_state = 'pending';
      }

      return { ...r, payment_state };
    });

    const totalRows = await this.dataSource.query(
      `SELECT COUNT(*) as total FROM reservations_addons ra 
       LEFT JOIN addons a ON ra.service_id = a.idaddons 
       LEFT JOIN reservations r ON ra.reservation_id = r.reservation_id 
       ${whereSql}`,
      qParams,
    );

    const total = Number(totalRows?.[0]?.total || 0);
    const totalPages = Math.ceil(total / limit);

    // Calculate summary statistics
    const summaryRows = await this.dataSource.query(
      `SELECT 
        SUM(COALESCE(ra.cost, 0)) as total_cost,
        SUM(COALESCE(ra.charged, 0)) as total_charged,
        SUM(COALESCE(ra.owed, 0)) as total_owed
       FROM reservations_addons ra 
       LEFT JOIN addons a ON ra.service_id = a.idaddons 
       LEFT JOIN reservations r ON ra.reservation_id = r.reservation_id 
       ${whereSql}`,
      qParams,
    );

    const summary = {
      total_cost: Number(summaryRows?.[0]?.total_cost || 0),
      total_charged: Number(summaryRows?.[0]?.total_charged || 0),
      total_owed: Number(summaryRows?.[0]?.total_owed || 0),
    };

    return {
      data: withStatus,
      total,
      page,
      limit,
      totalPages,
      summary,
    };
  }

  // --------- Options for dropdowns ---------
  async reservationOptions(search?: string, limit = 100) {
    const q: string[] = ['r.reservation_status = ?'];
    const p: any[] = ['active'];
    if (search) {
      q.push(
        `(r.reservation_id LIKE ? OR r.email LIKE ? OR CONCAT(r.name,' ',r.sur_name) LIKE ?)`,
      );
      p.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    const whereSql = `WHERE ${q.join(' AND ')}`;

    // When search is applied, ignore limit. When no search, apply limit.
    const limitSql = `LIMIT ?`;
    const queryParams = [...p, limit];

    const rows = await this.dataSource.query(
      `SELECT r.reservation_id, r.name, r.sur_name, r.date_from, r.date_to FROM reservations r ${whereSql} ORDER BY r.date_from DESC ${limitSql}`,
      queryParams,
    );
    return rows.map((r: any) => ({
      reservation_id: r.reservation_id,
      guest_name: `${r.name || ''} ${r.sur_name || ''}`.trim(),
      date_from: r.date_from,
      date_to: r.date_to,
    }));
  }

  async addonOptions(search?: string) {
    const q: string[] = [];
    const p: any[] = [];
    if (search) {
      q.push(`(a.name LIKE ?)`);
      p.push(`%${search}%`);
    }
    const whereSql = q.length ? `WHERE ${q.join(' AND ')}` : '';
    const rows = await this.dataSource.query(
      `SELECT a.idadDons as id, a.name, a.price_per_day, a.price_flat, a.price_increase FROM addons a ${whereSql} ORDER BY a.name ASC`,
      [...p],
    );
    return rows.map((a: any) => ({
      id: a.id || a.idadDons,
      name: a.name,
      price_per_day: a.price_per_day,
      price_flat: a.price_flat,
      price_increase: a.price_increase,
    }));
  }

  // --------- Logs for Addons ---------
  async getAddonChangeLogs(params: {
    reservationId?: string;
    changedBy?: string;
    limit?: number;
    page?: number;
  }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.max(1, Math.min(1000, Number(params.limit) || 50));
    const offset = (page - 1) * limit;

    const where: string[] = [`key_type = 'reservation_addon'`];
    const qParams: any[] = [];

    if (params.reservationId) {
      where.push('`key` = ?');
      qParams.push(params.reservationId);
    }

    if (params.changedBy) {
      where.push('data LIKE ?');
      qParams.push(`%${params.changedBy}%`);
    }

    const whereSql = `WHERE ${where.join(' AND ')}`;

    const rows = await this.dataSource.query(
      `SELECT 
        id,
        key_type,
        \`key\` as reservation_id,
        log_type,
        data,
        date
       FROM logs
       ${whereSql}
       ORDER BY date DESC
       LIMIT ? OFFSET ?`,
      [...qParams, limit, offset],
    );

    const totalRows = await this.dataSource.query(
      `SELECT COUNT(*) as total FROM logs ${whereSql}`,
      qParams,
    );

    const total = Number(totalRows?.[0]?.total || 0);
    const totalPages = Math.ceil(total / limit);

    return {
      data: rows.map((row: any) => {
        let parsedData = {};
        try {
          parsedData = row.data ? JSON.parse(row.data) : {};
        } catch {
          parsedData = { raw: row.data };
        }
        return {
          id: row.id,
          reservation_id: row.reservation_id,
          log_type: row.log_type,
          data: parsedData,
          date: row.date,
        };
      }),
      total,
      page,
      limit,
      totalPages,
    };
  }
}
