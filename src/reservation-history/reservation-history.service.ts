import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class ReservationHistoryService {
  constructor(@InjectDataSource() private dataSource: DataSource) {}

  async findAll() {
    try {
      const result = await this.dataSource.query('SELECT 1 as test');
      return { message: 'Reservation history service is working', result };
    } catch (error) {
      throw error;
    }
  }
}
