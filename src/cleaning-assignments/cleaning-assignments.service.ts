import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

@Injectable()
export class CleaningAssignmentsService {
  constructor(private dataSource: DataSource) {}

  async saveAnalysisResult(result: {
    date: string;
    city: string;
    suggested: {
      assignments: any[];
      messages: any[];
    };
    unassignedTasks: any[];
    withAssignments: any[];
  }): Promise<any> {
    const query = `
      INSERT INTO cleaning_analysis_results 
      (date, city, suggested_assignments, suggested_messages, unassigned_tasks, with_assignments, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())
    `;

    const parameters = [
      result.date,
      result.city,
      JSON.stringify(result.suggested.assignments),
      JSON.stringify(result.suggested.messages),
      JSON.stringify(result.unassignedTasks),
      JSON.stringify(result.withAssignments),
    ];

    const insertResult = await this.dataSource.query(query, parameters);
    return { id: insertResult.insertId, ...result };
  }

  async replaceAllAnalysisResults(
    results: Array<{
      date: string;
      city: string;
      suggested: {
        assignments: any[];
        messages: any[];
      };
      unassignedTasks: any[];
      withAssignments: any[];
    }>,
  ): Promise<any[]> {
    // First, delete all existing analysis results
    const deleteQuery = `DELETE FROM cleaning_analysis_results`;
    await this.dataSource.query(deleteQuery);

    // If no new results, return empty array
    if (results.length === 0) {
      return [];
    }

    // Prepare bulk insert query
    const values = results
      .map(() => '(?, ?, ?, ?, ?, ?, NOW(), NOW())')
      .join(', ');
    const insertQuery = `
      INSERT INTO cleaning_analysis_results 
      (date, city, suggested_assignments, suggested_messages, unassigned_tasks, with_assignments, created_at, updated_at)
      VALUES ${values}
    `;

    // Flatten the parameters array
    const parameters = results.flatMap((result) => [
      result.date,
      result.city,
      JSON.stringify(result.suggested.assignments),
      JSON.stringify(result.suggested.messages),
      JSON.stringify(result.unassignedTasks),
      JSON.stringify(result.withAssignments),
    ]);

    await this.dataSource.query(insertQuery, parameters);

    // Return the newly inserted records
    const selectQuery = `SELECT * FROM cleaning_analysis_results ORDER BY created_at DESC`;
    return await this.dataSource.query(selectQuery);
  }

  async getAllAnalysisResults(): Promise<any[]> {
    const query = `
      SELECT * FROM cleaning_analysis_results 
      ORDER BY created_at DESC
    `;
    return await this.dataSource.query(query);
  }

  async getAnalysisResultsByCity(city: string): Promise<any[]> {
    const query = `
      SELECT * FROM cleaning_analysis_results 
      WHERE city = ?
      ORDER BY created_at DESC
    `;
    return await this.dataSource.query(query, [city]);
  }
}
