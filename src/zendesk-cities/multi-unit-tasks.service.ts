import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Listing, ListingDocument } from 'src/pms/schemas/listing.schema';
import { BreezewayService } from './breezeway.service';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class MultiUnitTasksService {
  constructor(
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<ListingDocument>,
    private breezewayService: BreezewayService,
    @InjectDataSource() private dataSource: DataSource,
  ) {}

  /**
   * Get all sub-units for a given multi-unit listing
   * @param multiUnitId The external listing ID of the multi-unit
   * @returns Array of sub-unit external listing IDs
   */
  async getSubUnitsForMultiUnit(multiUnitId: string): Promise<any[]> {
    const query = `
      SELECT 
        aa.internal_name as externalListingId,
        ma.city,
        ma.bedrooms,
        ma.bathrooms,
        aa.multiunit_id as parentListingId,
        ma.multi_building,
        b.building_name,
        b.*
      FROM apartment_attributes aa
      LEFT JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
      LEFT JOIN buildings b ON b.building_name = ma.multi_building
      WHERE aa.multiunit_id = ?
    `;

    const subUnits = await this.dataSource.query(query, [multiUnitId]);

    return subUnits.map((unit) => ({
      externalListingId: unit.externalListingId,
      city: unit.city,
      bedrooms: unit.bedrooms,
      bathrooms: unit.bathrooms,
      parentListingId: unit.parentListingId,
      multi_building: unit.multi_building,
    }));
  }

  /**
   * Get departure clean tasks for multiple sub-units
   * @param multiUnitIds Array of multi-unit external listing IDs
   * @param start Start date for task search (YYYY-MM-DD)
   * @param end End date for task search (YYYY-MM-DD)
   * @returns Array of filtered tasks that meet the criteria
   */
  async getDepartureCleanTasksForMultiUnits(
    multiUnitIds: string[],
    start: string,
    end: string,
  ): Promise<any[]> {
    try {
      // Get all sub-units for all multi-units
      const subUnitPromises = multiUnitIds.map((multiUnitId) =>
        this.getSubUnitsForMultiUnit(multiUnitId),
      );

      const subUnitsArrays = await Promise.all(subUnitPromises);
      const allSubUnits = subUnitsArrays.flat();

      const checkoutReservations =
        await this.findReservationsWithCheckoutsInRange(
          allSubUnits.map((e) => e.externalListingId),
          start,
          end,
        );

      if (allSubUnits.length === 0) {
        console.log('No sub-units found for the provided multi-units');
        return [];
      }

      // Fetch breezeway users to validate assignments
      const breezewayUsers = await this.breezewayService.getBreezewayUsers();
      const validUserIds = new Set(breezewayUsers.map((user) => user.id));

      // Fetch tasks for all sub-units concurrently
      const taskPromises = allSubUnits.map((subUnitId) =>
        this.breezewayService.getBreezewayTasksByPropertyId(
          subUnitId.externalListingId,
          start,
          end,
          'housekeeping',
        ),
      );

      const allTasksArrays = await Promise.all(taskPromises);
      const allTasks = allTasksArrays.flat();

      // Filter tasks based on criteria
      const filteredTasks = allTasks
        .filter((task) => {
          // Check if task name contains "Departure Clean"
          const hasDepartureClean =
            task.name && task.name.toLowerCase().includes('departure clean');

          // Check if department is housekeeping
          const isHousekeeping = task.type_department === 'housekeeping';

          return hasDepartureClean && isHousekeeping;
        })
        .map((task) => {
          const checkoutReservation = checkoutReservations.find(
            (reservation) =>
              reservation.date_to == task.scheduled_date &&
              reservation.property_id == task.reference_property_id,
          );

          // Filter assignments to only include users that exist in breezeway users list
          const validAssignments = task.assignments.filter((assignment) => {
            return validUserIds.has(assignment.assignee_id);
          });

          return {
            scheduledDate: task.scheduled_date,
            unitId: task.reference_property_id,
            assignments: validAssignments.map((assignment) => {
              return {
                cleanerId: assignment.assignee_id,
                cleanerName: assignment.name,
              };
            }),
            city: allSubUnits.find(
              (subUnit) =>
                subUnit.externalListingId === task.reference_property_id,
            )?.city,
            bedrooms: allSubUnits.find(
              (subUnit) =>
                subUnit.externalListingId === task.reference_property_id,
            )?.bedrooms,
            bathrooms: allSubUnits.find(
              (subUnit) =>
                subUnit.externalListingId === task.reference_property_id,
            )?.bathrooms,
            buildingId:
              allSubUnits.find(
                (subUnit) =>
                  subUnit.externalListingId === task.reference_property_id,
              )?.multi_building || 'not mentioned',
            breezewayTaskId: task.id,
            checkoutReservation,
          };
        });

      return filteredTasks;
    } catch (error) {
      console.error(
        'Error fetching departure clean tasks for multi-units:',
        error,
      );
      throw new BadRequestException(
        'Failed to fetch departure clean tasks for multi-units',
      );
    }
  }

  /**
   * Get departure clean tasks for a single multi-unit
   * @param multiUnitId The external listing ID of the multi-unit
   * @param start Start date for task search (YYYY-MM-DD)
   * @param end End date for task search (YYYY-MM-DD)
   * @returns Array of filtered tasks that meet the criteria
   */
  async getDepartureCleanTasksForMultiUnit(
    multiUnitId: string,
    start: string,
    end: string,
  ): Promise<any[]> {
    return this.getDepartureCleanTasksForMultiUnits([multiUnitId], start, end);
  }

  /**
   * Find reservations with checkouts (date_to) within a given date range for specific subunits
   * @param subunits Array of subunit IDs to search for
   * @param startDate Start date in YYYY-MM-DD format
   * @param endDate End date in YYYY-MM-DD format
   * @returns Array of reservations with checkouts in the specified date range
   */
  async findReservationsWithCheckoutsInRange(
    subunits: string[],
    startDate: string,
    endDate: string,
  ): Promise<any[]> {
    try {
      // Validate inputs
      if (!subunits || subunits.length === 0) {
        throw new BadRequestException('Subunits array cannot be empty');
      }

      if (!startDate || !endDate) {
        throw new BadRequestException('Start date and end date are required');
      }

      // Validate date format (YYYY-MM-DD)
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!dateRegex.test(startDate) || !dateRegex.test(endDate)) {
        throw new BadRequestException('Date format must be YYYY-MM-DD');
      }

      // Build the query to find reservations with checkouts in the date range
      const query = `
        SELECT 
          *
        FROM reservations 
        WHERE property_id IN (${subunits.map(() => '?').join(',')})
          AND date_to BETWEEN ? AND ?
          AND reservation_status = 'active'
        ORDER BY date_to ASC, reservation_id ASC
      `;

      // Execute the query with parameters
      const parameters = [...subunits, startDate, endDate];
      const reservations = await this.dataSource.query(query, parameters);

      return reservations;
    } catch (error) {
      console.error(
        'Error finding reservations with checkouts in range:',
        error,
      );
      throw new BadRequestException(
        'Failed to find reservations with checkouts in the specified date range',
      );
    }
  }
}
