import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from 'src/users/schemas/user.schema';
import { DataSource } from 'typeorm';
import { ZendeskBuildingPortalService } from 'src/zendesk-building-portal/zendesk-building-portal.service';

@Injectable()
export class ZendeskUnitsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectModel(User.name, 'listings') private userModel: Model<UserDocument>,
    private readonly buildingPortalService: ZendeskBuildingPortalService,
  ) {}

  async getAllUnitsWithReservations(
    user,
    selectedBuilding?: string,
    _showAllResidents?: boolean, // Deprecated - kept for backward compatibility but not used
    filterCityFitness?: boolean,
  ) {
    const userEmail = user.email || '';

    // Get all buildings assigned to this user
    const userDoc = await this.userModel.findOne({ email: userEmail });
    const userBuildings =
      userDoc?.buildings && userDoc.buildings.length > 0
        ? userDoc.buildings
        : [user.username]; // Fallback to username for backward compatibility

    // Determine which building(s) to use
    let buildings: string[];
    if (selectedBuilding) {
      // Check if the selected building is in the user's assigned buildings
      if (userBuildings.includes(selectedBuilding)) {
        buildings = [selectedBuilding];
      } else {
        // If selected building is not in user's buildings, fall back to all buildings
        buildings = userBuildings;
      }
    } else {
      // No building specified, use all buildings
      buildings = userBuildings;
    }

    // Check if this is City Fitness portal
    const isCityFitness = userEmail === 'cityfitness@hyatus.com';

    // Never apply SQL-level filtering - we want to show all residents by default
    // Filtering will be done post-query if filterCityFitness is explicitly true
    const applyCityFitnessFilter = false;

    // Fetch data for selected building(s)
    const allBuildingsData = await Promise.all(
      buildings.map((building) =>
        this.getUnitsForBuilding(
          building,
          userEmail,
          isCityFitness,
          applyCityFitnessFilter,
        ),
      ),
    );

    // Flatten all units from selected building(s)
    let units = allBuildingsData.flat();

    // Apply post-query filtering ONLY if filterCityFitness is explicitly true
    // This shows the ENTIRE reservation if ANY guest has City Fitness
    if (filterCityFitness === true) {
      units = units.filter((unit) => unit.hasCityFitnessMembership);
    }

    return units;
  }

  private async getUnitsForBuilding(
    building: string,
    userEmail: string,
    isCityFitness: boolean,
    applyCityFitnessFilter: boolean,
  ) {
    // Build the base query with optional City Fitness filtering
    // NOTE: Use aa.building (from apartment_attributes) instead of ma.multi_building
    // This handles the exception case of multiunit 2789103 where units have different buildings
    const baseQuery = `
      SELECT 
        aa.unit_number,
        aa.internal_name,
        r.reservation_id,
        r.date_from,
        r.reservation_status,
        r.date_to,
        r.length_of_stay,
        r.booked_on_behalf_of,
        r.name AS res_name,
        r.sur_name AS res_surname,
        ag.name AS ag_name,
        ag.sur_name AS ag_surname,
        ag.is_primary_guest,
        pr.number_of_vehicles,
        pr.vehicle_type,
        COALESCE(pr.vehicle_type_cleaned, pr.vehicle_type) AS vehicle_type_cleaned,
        aa.apartment_attributes_apt_ready,
        r.is_city_fitness_guest AS res_is_city_fitness_guest,
        ag.is_city_fitness_guest AS ag_is_city_fitness_guest,
        aa.building AS multi_building,
        b.city_fitness AS building_city_fitness
      FROM apartment_attributes aa
      LEFT JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
      LEFT JOIN buildings b ON aa.building = b.building_name
      LEFT JOIN reservations r ON r.property_id = aa.internal_name 
      LEFT JOIN additional_guests ag ON ag.reservation_id = r.reservation_id AND ag.is_primary_guest = 1
      LEFT JOIN perm_res pr ON r.reservation_id = pr.reservation_id
      WHERE aa.building = ?
        AND (ma.multi_show_admin_portal IS NULL OR ma.multi_show_admin_portal = 1)
        AND (aa.show_admin_portal IS NULL OR aa.show_admin_portal = 1)
      ${applyCityFitnessFilter ? 'AND (r.is_city_fitness_guest = 1 OR ag.is_city_fitness_guest = 1)' : ''}
      ORDER BY aa.unit_number
    `;

    const [unitsWithReservations, trulyUnoccupiedUnits, additionalGuests] =
      await Promise.all([
        this.dataSource.query(baseQuery, [building]),
        this.dataSource.query(
          `
        SELECT 
          aa.unit_number,
          aa.internal_name,
          aa.apartment_attributes_apt_ready,
          b.city_fitness AS building_city_fitness
        FROM apartment_attributes aa
        LEFT JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
        LEFT JOIN buildings b ON aa.building = b.building_name
        LEFT JOIN reservations r
          ON r.property_id = aa.internal_name
          AND r.date_from <= CURRENT_DATE
          AND r.date_to > CURRENT_DATE
          AND r.reservation_status = 'active'
        WHERE r.reservation_id IS NULL
          AND aa.building = ?
          AND (ma.multi_show_admin_portal IS NULL OR ma.multi_show_admin_portal = 1)
          AND (aa.show_admin_portal IS NULL OR aa.show_admin_portal = 1)
      `,
          [building],
        ),
        // Fetch all additional guests for all reservations
        this.dataSource.query(
          `
        SELECT 
          ag.id,
          ag.reservation_id,
          ag.name,
          ag.sur_name,
          ag.is_primary_guest,
          ag.is_remote_leased_by,
          ag.is_city_fitness_guest
        FROM additional_guests ag
        JOIN reservations r ON r.reservation_id = ag.reservation_id
        JOIN apartment_attributes aa ON aa.internal_name = r.property_id
        LEFT JOIN multiunit_attributes ma ON aa.multiunit_id = ma.multiunit_id
        WHERE aa.building = ?
          AND (ma.multi_show_admin_portal IS NULL OR ma.multi_show_admin_portal = 1)
          AND (aa.show_admin_portal IS NULL OR aa.show_admin_portal = 1)
        ${applyCityFitnessFilter ? 'AND (r.is_city_fitness_guest = 1 OR ag.is_city_fitness_guest = 1)' : ''}
      `,
          [building],
        ),
      ]);

    // Get logo from S3 using building + email
    let logo = '';
    try {
      const logoResult = await this.buildingPortalService.getBuildingLogoUrl(
        building,
        userEmail,
      );
      if (logoResult.url) {
        logo = logoResult.url;
      }
    } catch (error) {
      console.warn(
        `Failed to get logo for building ${building}:`,
        error.message,
      );
    }

    // Group additional guests by reservation_id for easy lookup
    const guestsByReservation = {};
    additionalGuests.forEach((guest) => {
      if (!guestsByReservation[guest.reservation_id]) {
        guestsByReservation[guest.reservation_id] = [];
      }
      guestsByReservation[guest.reservation_id].push({
        name: guest.name,
        surname: guest.sur_name,
        isPrimaryGuest:
          guest.is_primary_guest === 1 || guest.is_primary_guest === true,
        isRemoteLeasedBy:
          guest.is_remote_leased_by === 1 || guest.is_remote_leased_by === true,
        isCityFitnessGuest:
          guest.is_city_fitness_guest === 1 ||
          guest.is_city_fitness_guest === true,
        guestId: guest.id,
      });
    });

    // Map currently reserved or arriving units
    const processed = unitsWithReservations
      .filter((unit) => unit.reservation_id) // Skip completely null rows
      .map((unit) => {
        const cleanName = (name?: string | null, surname?: string | null) => {
          const validName =
            typeof name === 'string' &&
            name.toLowerCase() !== 'null' &&
            name.trim() !== ''
              ? name
              : '';
          const validSurname =
            typeof surname === 'string' &&
            surname.toLowerCase() !== 'null' &&
            surname !== 'not provided'
              ? surname
              : '';
          return `${validName} ${validSurname}`.trim();
        };

        const isBookedOnBehalf =
          unit.booked_on_behalf_of == true || unit.booked_on_behalf_of == 1;
        const isPrimaryGuest =
          unit.is_primary_guest == true || unit.is_primary_guest == 1;

        // Get additional guests for this reservation
        const additionalGuestsList =
          guestsByReservation[unit.reservation_id] || [];

        // Set guestName field - prioritize primary guest from additional guests, then booked on behalf logic
        const primaryGuestFromList = additionalGuestsList.find(
          (guest) => guest.isPrimaryGuest,
        );
        const guestName = primaryGuestFromList
          ? cleanName(primaryGuestFromList.name, primaryGuestFromList.surname)
          : isBookedOnBehalf
            ? cleanName(unit.ag_name, unit.ag_surname)
            : cleanName(unit.res_name, unit.res_surname);

        // Set leasedBy field - check if there's a remote lessee, otherwise use reservation name
        const remoteLessee = additionalGuestsList.find(
          (guest) => guest.isRemoteLeasedBy,
        );
        const leasedBy = remoteLessee
          ? cleanName(remoteLessee.name, remoteLessee.surname)
          : cleanName(unit.res_name, unit.res_surname);

        // Check for City Fitness membership at guest level:
        // 1. Primary guest in reservations table (r.is_city_fitness_guest) - manually set per guest
        // 2. Any additional guest has it (ag.is_city_fitness_guest) - manually set per guest
        // Building-level city_fitness (b.city_fitness) controls UI visibility on frontend
        const resPrimaryGuestCityFitness = unit.res_is_city_fitness_guest === 1;
        const hasCityFitnessMembership =
          resPrimaryGuestCityFitness ||
          additionalGuestsList.some((guest) => guest.isCityFitnessGuest);

        // Check for City Fitness label - show for primary guests or additional guests with is_city_fitness_guest = 1
        const cityFitnessGuest = additionalGuestsList.find(
          (guest) => guest.isCityFitnessGuest,
        );
        const isPrimaryGuestCityFitness =
          (primaryGuestFromList && primaryGuestFromList.isCityFitnessGuest) ||
          resPrimaryGuestCityFitness;
        const showCityFitnessLabel =
          isCityFitness && (isPrimaryGuestCityFitness || cityFitnessGuest);

        const moveIn = unit.date_from ? unit.date_from : null;

        // End date visibility rule:
        // - Preserve explicit override for a specific reservation + user
        // - Otherwise, for stays below a threshold, decide to show 'Flexible' based on a deterministic random
        //   to keep behavior stable across requests.
        const thresholdDefault = 20; // default threshold days
        const thresholdEnv = parseInt(
          process.env.UNIT_FLEX_THRESHOLD_DAYS || '',
          10,
        );
        const threshold =
          Number.isFinite(thresholdEnv) && thresholdEnv > 0
            ? thresholdEnv
            : thresholdDefault;
        const probDefault = 0.5; // default probability to show Flexible when below threshold
        const probEnv = parseFloat(process.env.UNIT_FLEX_PROBABILITY || '');
        const flexProbability =
          isFinite(probEnv) && probEnv >= 0 && probEnv <= 1
            ? probEnv
            : probDefault;

        let moveOut;
        if (unit.length_of_stay && unit.length_of_stay < threshold) {
          // Deterministic randomization per reservation/building to avoid flicker across page loads
          const key = `${unit.reservation_id}|${building}`;
          const r = stableRandomForKey(key);
          const showFlexible = r < flexProbability;
          moveOut = showFlexible ? 'Flexible' : unit.date_to || null;
        } else {
          moveOut = unit.date_to || null;
        }

        // Determine cleaning status based on apartment_attributes_apt_ready
        // This follows the same pattern as in zendesk-listing.service.ts
        const cleaningStatus =
          unit.apartment_attributes_apt_ready === 1
            ? 'clean'
            : unit.apartment_attributes_apt_ready === 0
              ? 'dirty'
              : unit.apartment_attributes_apt_ready === 2
                ? 'cleaning'
                : 'unknown';

        // Determine unit category (occupied or arriving_today)
        const category = determineUnitCategory(unit);

        return {
          unitNumber: unit.unit_number,
          internalName: unit.internal_name,
          reservationId: unit.reservation_id,
          guestName,
          leasedBy,
          moveIn,
          moveOut,
          building,
          logo,
          hasVehicle: unit.number_of_vehicles && unit.number_of_vehicles > 0,
          vehicleType:
            unit.number_of_vehicles > 0 ? unit.vehicle_type_cleaned : null,
          category,
          isPrimaryGuest,
          additionalGuests: additionalGuestsList,
          cleaningStatus,
          cityFitnessLabel: showCityFitnessLabel
            ? 'City Fitness Sign Up'
            : null,
          hasCityFitnessMembership,
          primaryGuestCityFitness: resPrimaryGuestCityFitness,
          multi_building: unit.multi_building,
          buildingCityFitness: unit.building_city_fitness === 1,
        };
      });

    // Map unoccupied separately
    const unoccupied = trulyUnoccupiedUnits.map((unit) => ({
      unitNumber: unit.unit_number,
      internalName: unit.internal_name,
      reservationId: null,
      guestName: null,
      leasedBy: null,
      moveIn: null,
      moveOut: null,
      building,
      logo,
      hasVehicle: false,
      vehicleType: null,
      category: 'unoccupied' as const,
      isPrimaryGuest: false,
      additionalGuests: [],
      cityFitnessLabel: null,
      hasCityFitnessMembership: false,
      cityFitnessOnReservation: false,
      primaryGuestCityFitness: false,
      multi_building: null,
      buildingCityFitness: unit.building_city_fitness === 1,
    }));

    // Return combined list
    return [...processed, ...unoccupied];
  }

  /**
   * No-op function kept for backwards compatibility
   * Reservation-level city_fitness column no longer exists
   * City Fitness is now tracked at:
   * - Building level: buildings.city_fitness (controls UI visibility)
   * - Guest level: reservations.is_city_fitness_guest and additional_guests.is_city_fitness_guest
   */
  private async autoUpdateReservationCityFitness(
    _reservationId: string,
  ): Promise<void> {
    // No longer needed - city_fitness column removed from reservations table
    // Parameter kept for backwards compatibility with existing function signatures
    void _reservationId;
    return;
  }

  async updatePrimaryGuestCityFitness(
    reservationId: string,
    isCityFitnessGuest: boolean,
  ): Promise<{ success: boolean; message: string }> {
    try {
      // Update primary guest city fitness flag
      const result = await this.dataSource.query(
        'UPDATE reservations SET is_city_fitness_guest = ? WHERE reservation_id = ?',
        [isCityFitnessGuest ? 1 : 0, reservationId],
      );

      if (result.affectedRows === 0) {
        return { success: false, message: 'Reservation not found' };
      }

      // Auto-update reservation-level flag based on all guests
      await this.autoUpdateReservationCityFitness(reservationId);

      return {
        success: true,
        message: `City Fitness status ${isCityFitnessGuest ? 'enabled' : 'disabled'} for primary guest on reservation ${reservationId}`,
      };
    } catch (error) {
      throw new Error(
        `Failed to update primary guest city fitness: ${error.message}`,
      );
    }
  }

  async updateAdditionalGuestCityFitness(
    guestId: number,
    isCityFitnessGuest: boolean,
  ): Promise<{ success: boolean; message: string }> {
    try {
      // First, get the reservation_id for this guest
      const [guest] = await this.dataSource.query(
        'SELECT reservation_id FROM additional_guests WHERE id = ?',
        [guestId],
      );

      if (!guest) {
        return { success: false, message: 'Additional guest not found' };
      }

      // Update additional guest city fitness flag
      const result = await this.dataSource.query(
        'UPDATE additional_guests SET is_city_fitness_guest = ? WHERE id = ?',
        [isCityFitnessGuest ? 1 : 0, guestId],
      );

      if (result.affectedRows === 0) {
        return { success: false, message: 'Additional guest not found' };
      }

      // Auto-update reservation-level flag based on all guests
      await this.autoUpdateReservationCityFitness(guest.reservation_id);

      return {
        success: true,
        message: `City Fitness status ${isCityFitnessGuest ? 'enabled' : 'disabled'} for guest ${guestId}`,
      };
    } catch (error) {
      throw new Error(
        `Failed to update additional guest city fitness: ${error.message}`,
      );
    }
  }

  async getReservationWithGuests(reservationId: string): Promise<any> {
    try {
      const [reservation] = await this.dataSource.query(
        `SELECT 
          r.reservation_id,
          r.name,
          r.sur_name,
          r.email,
          r.is_city_fitness_guest,
          r.property_id,
          aa.building,
          aa.unit_number
        FROM reservations r
        LEFT JOIN apartment_attributes aa ON r.property_id = aa.internal_name
        WHERE r.reservation_id = ?`,
        [reservationId],
      );

      if (!reservation) {
        return null;
      }

      const additionalGuests = await this.dataSource.query(
        `SELECT 
          id,
          name,
          sur_name,
          email,
          phone,
          is_primary_guest,
          is_remote_leased_by,
          is_city_fitness_guest
        FROM additional_guests
        WHERE reservation_id = ?`,
        [reservationId],
      );

      return {
        ...reservation,
        additional_guests: additionalGuests,
      };
    } catch (error) {
      throw new Error(
        `Failed to get reservation with guests: ${error.message}`,
      );
    }
  }
}

// Deterministic pseudo-random number in [0,1) based on a string key
function stableRandomForKey(key: string): number {
  // FNV-1a 32-bit hash
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash =
      (hash +
        ((hash << 1) +
          (hash << 4) +
          (hash << 7) +
          (hash << 8) +
          (hash << 24))) >>>
      0;
  }
  // Map to [0,1)
  return (hash >>> 0) / 0xffffffff;
}

function stripTime(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function parseDateYMD(dateInput: string | Date): Date {
  if (typeof dateInput === 'string') {
    const [y, m, d] = dateInput.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return stripTime(dateInput);
}

function determineUnitCategory(unit: {
  reservation_id?: any;
  reservation_status?: string;
  date_from?: string | Date;
  date_to?: string | Date;
}): 'arriving_today' | 'occupied' | null {
  // 1) Build “today” & “yesterday” in EST (stripped to dates)
  const nowEST = new Date(
    new Date().toLocaleString('en-US', { timeZone: 'America/New_York' }),
  );
  const todayEST = stripTime(nowEST);
  const yesterdayEST = new Date(todayEST.getTime() - 24 * 60 * 60 * 1000);

  // 2) Hour in EST for edge-case cutoffs
  const currentHourEST = parseInt(
    new Date().toLocaleString('en-US', {
      timeZone: 'America/New_York',
      hour12: false,
      hour: 'numeric',
    }),
  );

  // 3) Validate we have an active reservation
  if (
    !unit.reservation_id ||
    unit.reservation_status !== 'active' ||
    !unit.date_from ||
    !unit.date_to
  ) {
    return null;
  }

  // 4) Parse & strip the incoming dates
  const dateFrom = parseDateYMD(unit.date_from);
  const dateTo = parseDateYMD(unit.date_to);

  // 5) Arriving today: any check-in on today, or very late yesterday
  if (
    dateFrom.getTime() === todayEST.getTime() ||
    (dateFrom.getTime() === yesterdayEST.getTime() && currentHourEST < 6)
  ) {
    return 'arriving_today';
  }

  // 6) Occupied if mid-stay, or checking out today before noon
  if (
    (dateFrom.getTime() < todayEST.getTime() &&
      dateTo.getTime() > todayEST.getTime()) ||
    (dateTo.getTime() === todayEST.getTime() && currentHourEST < 12)
  ) {
    return 'occupied';
  }

  // 7) Otherwise: leave null (falls through to your “unoccupied” SQL)
  return null;
}
