# Airbnb Multiunit ID Modification & Minimum Stay Validation Feature

## Overview

This system includes two main features:

1. **Airbnb Multiunit Modification**: Enables modification of multiunit IDs for Airbnb reservations while maintaining strict controls and audit trails. Previously, Airbnb reservations were completely blocked from modifications. Now, multiunit ID changes are allowed with specific safeguards.

2. **Minimum Stay Validation**: Automatically handles cases where reservation creation or modification fails due to minimum stay requirements by temporarily adjusting minimum stay values and retrying the operation.

## Key Features

### Airbnb Multiunit Modification

#### Airbnb-Specific Validation
- **Date Modification Block**: Prevents any date changes for Airbnb reservations
- **Multiunit ID Changes Only**: Allows only `multiunit_id` modifications for Airbnb bookings
- **Channel Detection**: Automatically identifies Airbnb reservations via channel field

#### Safety Mechanisms
- **Single Modification Rule**: Prevents multiple multiunit changes using `booked_as_multiunit_id` flag
- **Original Data Backup**: Stores original `multiunit_id` in `booked_as_multiunit_id` field
- **Auto Switch Flag**: Sets `auto_switch_ru_back` to `TRUE` for potential future automation

#### Comprehensive Logging
- **Pre-modification Logging**: Records backup data before changes
- **Success/Failure Tracking**: Logs all modification attempts with outcomes
- **Email Notifications**: Sends confirmation emails for successful modifications
- **Error Handling**: Detailed error logging for troubleshooting

### Minimum Stay Validation

#### Automatic Detection
- **Status ID Monitoring**: Detects Rentals United Status ID '1' (no availability) responses
- **Smart Retry Logic**: Automatically triggers minimum stay validation when appropriate
- **Both Creation and Modification**: Works for both new reservations and existing reservation changes

#### Kamrul Calendar Integration
- **Real-time Minimum Stay Retrieval**: Fetches current minimum stay values from Kamrul API
- **Authenticated Access**: Uses secure API key for calendar endpoint access
- **Date Range Filtering**: Queries specific date ranges for accurate minimum stay data

#### Temporary Minimum Stay Management
- **Dynamic Updates**: Temporarily adjusts minimum stay to match reservation length
- **Automatic Reversion**: Restores original minimum stay values after operation
- **Rentals United API Integration**: Uses `Push_PutAvbUnits_RQ` for minimum stay updates
- **Error Recovery**: Handles failures gracefully with proper cleanup

## Database Changes

### Required Migration

Run the migration file: `002_add_auto_switch_ru_back_column.sql`

```sql
ALTER TABLE reservations 
ADD COLUMN auto_switch_ru_back BOOLEAN DEFAULT FALSE;
```

### Existing Fields Used

- `booked_as_multiunit_id`: Already exists, stores original multiunit ID
- `multiunit_id`: Updated to new unit after successful modification

## API Usage Examples

### Airbnb Multiunit Modification

#### Successful Multiunit Modification

```bash
curl -X PUT "http://localhost:3000/zendesk-reservations/modify/12345" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your-token" \
  -d '{
    "multiunit_id": "NEW_UNIT_123",
    "comments": "Guest requested unit change due to accessibility needs"
  }'
```

**Response:**
```json
{
  "success": true,
  "message": "Reservation modified successfully",
  "data": {
    "reservation_id": "12345",
    "old_multiunit_id": "ORIGINAL_UNIT_456",
    "new_multiunit_id": "NEW_UNIT_123",
    "booked_as_multiunit_id": "ORIGINAL_UNIT_456",
    "auto_switch_ru_back": true
  }
}
```

#### Blocked Date Modification (Airbnb)

```bash
curl -X PUT "http://localhost:3000/zendesk-reservations/modify/12345" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your-token" \
  -d '{
    "date_from": "2024-02-01",
    "date_to": "2024-02-05",
    "comments": "Attempting to change dates"
  }'
```

**Response:**
```json
{
  "success": false,
  "error": "Date modifications are not allowed for Airbnb reservations. Only multiunit_id changes are permitted.",
  "statusCode": 400
}
```

#### Blocked Multiple Modifications

```bash
curl -X PUT "http://localhost:3000/zendesk-reservations/modify/12345" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your-token" \
  -d '{
    "multiunit_id": "ANOTHER_UNIT_789",
    "comments": "Second attempt to change unit"
  }'
```

**Response:**
```json
{
  "success": false,
  "error": "This Airbnb reservation has already been modified. Multiple multiunit changes are not allowed.",
  "statusCode": 400
}
```

### Minimum Stay Validation

#### Reservation Creation with Automatic Minimum Stay Handling

```bash
curl -X POST "http://localhost:3000/zendesk-reservations/create" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer your-token" \
  -d '{
    "apiKeyId": "507f1f77bcf86cd799439011",
    "propertyId": "3824643",
    "dateFrom": "2024-02-01",
    "dateTo": "2024-02-03",
    "numberOfGuests": 2,
    "clientPrice": 200,
    "name": "John",
    "surname": "Doe",
    "email": "john.doe@example.com",
    "isBlock": false
  }'
```

**Scenario**: If the property has a 3-day minimum stay but the reservation is only 2 days, the system will:
1. Detect the Status ID '1' response from Rentals United
2. Fetch current minimum stay (3 days) from Kamrul calendar API
3. Temporarily update minimum stay to 2 days
4. Retry the reservation creation
5. Revert minimum stay back to 3 days

**Response:**
```json
{
  "success": true,
  "reservationId": "RU_12345678",
  "message": "Reservation created successfully in Rentals United. Database will be updated via webhook.",
  "data": {
    "reservationId": "RU_12345678",
    "propertyId": "3824643",
    "dateFrom": "2024-02-01",
    "dateTo": "2024-02-03",
    "numberOfGuests": 2,
    "reservationStatus": "Confirmed",
    "lengthOfStay": 2,
    "guestName": "John",
    "guestSurname": "Doe",
    "email": "john.doe@example.com"
  }
}
```

#### Kamrul Calendar API Integration

The system automatically calls the Kamrul calendar endpoint to retrieve minimum stay information:

```bash
curl -X GET "https://api.gptpricing.com/calendar/listing/3824643?externalListingId=3824643&startDate=2024-02-01&endDate=2024-02-03" \
  -H "Content-Type: application/json" \
  -H "x-auth-key: fwkh2398yh2l*fkhwjlb_fwe+fwkjf23"
```

**Expected Response:**
```json
[
  {
    "date": "2024-02-01",
    "available": true,
    "minStay": 3,
    "price": 100
  }
]
```

## Implementation Details

### Service Methods

#### `handleAirbnbMultiunitModification`
This method orchestrates the entire Airbnb multiunit modification process:
1. Validates that `booked_as_multiunit_id` is not already set
2. Updates database with backup data and `auto_switch_ru_back` flag
3. Calls Rentals United API for the modification
4. Updates `multiunit_id` on success
5. Logs all operations and sends email notifications

#### `modifyStayInRentalsUnited`
Handles the actual API communication with Rentals United:
- Constructs XML payload for `Push_ModifyStay_RQ`
- Manages authentication and HTTP requests
- Parses XML responses and handles errors
- Includes minimum stay validation for Status ID '1' responses
- Returns structured response data

#### `handleMinimumStayValidation`
Manages minimum stay validation when reservation modifications fail:
1. Calculates reservation length in days
2. Fetches current minimum stay from Kamrul calendar API
3. Compares minimum stay with reservation length
4. Temporarily updates minimum stay if needed
5. Retries the modification
6. Reverts minimum stay to original value

#### `createRentalsUnitedReservation`
Handles reservation creation with minimum stay validation:
- Creates reservations using `Push_PutConfirmedReservationMulti_RQ`
- Detects Status ID '1' (no availability) responses
- Triggers minimum stay validation and retry logic
- Manages temporary minimum stay updates during creation

### Process Flow

1. **Validation**: Check if reservation is Airbnb and validate request
2. **Safety Check**: Verify `booked_as_multiunit_id` is not already set
3. **Backup**: Set `booked_as_multiunit_id` and `auto_switch_ru_back`
4. **RU API Call**: Modify reservation in Rentals United
5. **Database Update**: Update `multiunit_id` if RU call succeeds
6. **Logging**: Record all operations with detailed breakdown
7. **Email**: Send confirmation if requested and successful

### Error Handling

- All errors are logged with full context
- Database rollback is not implemented (backup fields remain set)
- Failed RU API calls do not update the local `multiunit_id`
- Comprehensive error messages for debugging

## Monitoring and Maintenance

### Key Metrics to Monitor
- Number of Airbnb multiunit modifications per day
- Success/failure rates of modifications and creations
- Minimum stay validation trigger frequency
- Email delivery success rates
- Database query performance for reservation lookups
- Kamrul calendar API response times and success rates

### Queries for Monitoring

```sql
-- Find reservations that have been modified
SELECT reservation_id, multiunit_id, booked_as_multiunit_id, auto_switch_ru_back
FROM reservations 
WHERE booked_as_multiunit_id IS NOT NULL;

-- Find reservations flagged for auto-switch back
SELECT reservation_id, multiunit_id, booked_as_multiunit_id
FROM reservations 
WHERE auto_switch_ru_back = TRUE;

-- Check modification logs
SELECT * FROM logs 
WHERE action LIKE 'airbnb_multiunit%' 
ORDER BY created_at DESC;
```

### Regular Maintenance

- Monitor the `auto_switch_ru_back` flag usage
- Review modification logs for patterns or issues
- Ensure email templates remain current
- Validate Rentals United API integration health
- Monitor minimum stay validation effectiveness
- Check for any stuck minimum stay values that weren't reverted
- Verify Kamrul calendar API authentication and endpoints
- Consider implementing automated switch-back functionality if needed
- Regular audits of modified reservations vs. original bookings

## Security and Compliance

- All modifications require valid API key and user authentication
- Complete audit trail maintained in logs table
- Original booking information preserved in `booked_as_multiunit_id`
- One-time modification limit prevents abuse
- Email notifications for transparency