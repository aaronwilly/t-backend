import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Listing, ListingDocument } from 'src/pms/schemas/listing.schema';
import { BreezewayService } from './breezeway.service';
import { MultiUnitTasksService } from './multi-unit-tasks.service';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import OpenAI from 'openai';
import { keys } from 'src/configs/keys';
import { HttpService } from '@nestjs/axios';
import { CleaningTasksAiChatDto } from './dto/cleaning-tasks-ai-chat.dto';
import { ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import { GuestyService } from 'src/pms/connectorServices/guesty.service';
import { AiInstructionService } from './ai-instruction.service';
import { queryParamMaker } from 'src/helpers/queryParamMaker';

const client = new OpenAI({
  apiKey: keys.openAI.apiKey,
});

const modelSettings = {
  model: 'gpt-4.1',
  temperature: 0.0,
};

@Injectable()
export class CleaningTasksAiChatService {
  constructor(
    @InjectModel(Listing.name, 'listings')
    private listingModel: Model<ListingDocument>,
    @InjectDataSource() private dataSource: DataSource,
    private breezewayService: BreezewayService,
    private multiUnitTasksService: MultiUnitTasksService,
    private httpService: HttpService,
    private guestyService: GuestyService,
    private aiInstructionService: AiInstructionService,
  ) {}

  /**
   * Filter Breezeway users based on their availability for a specific day
   * @param users Array of Breezeway users
   * @param date Date string in YYYY-MM-DD format
   * @returns Filtered array of available users for that day
   */
  private filterAvailableUsersForDay(users: any[], date: string): any[] {
    const dayOfWeek = new Date(date)
      .toLocaleDateString('en-US', { weekday: 'long' })
      .toLowerCase();

    return users.filter((user) => {
      // Check if user has shifts data
      if (!user.shifts || typeof user.shifts !== 'object') {
        return false;
      }

      // Get the day's shift data
      const dayShifts = user.shifts[dayOfWeek];

      // Check if the day is active
      if (!dayShifts || !dayShifts.active) {
        return false;
      }

      return true;
    });
  }

  /**
   * Replace cleaner IDs with cleaner names in text
   * @param text The text containing cleaner IDs
   * @param allBreezewayUsers Array of all Breezeway users
   * @returns Text with cleaner IDs replaced by names
   */
  private replaceCleanerIdsWithNames(
    text: string,
    allBreezewayUsers: any[],
  ): string {
    if (!text || !allBreezewayUsers) return text;

    // Ensure text is a string
    if (typeof text !== 'string') {
      return String(text || '');
    }

    let result = text;

    // Create a map of cleaner IDs to cleaner names from allBreezewayUsers
    const cleanerMap = new Map();
    allBreezewayUsers.forEach((user) => {
      cleanerMap.set(
        user.id,
        user.name || `${user.first_name} ${user.last_name}`,
      );
    });

    // Replace cleaner IDs with names in the text
    cleanerMap.forEach((cleanerName, cleanerId) => {
      const regex = new RegExp(`\\b${cleanerId}\\b`, 'g');
      result = result.replace(regex, cleanerName || `Cleaner ${cleanerId}`);
    });

    return result;
  }

  /**
   * Generate AI chat suggestions for cleaning tasks
   * @param dto The DTO containing multi-unit IDs, date range, and reasoning options
   * @returns AI-generated chat suggestion
   */
  async generateCleaningTaskChatSuggestion(
    dto: CleaningTasksAiChatDto,
  ): Promise<string> {
    const {
      multiUnitIds,
      start,
      end,
      enableReasoning = false,
      reasoningEffort = 'medium',
    } = dto;
    const { rawDataOnly = false } = dto;

    try {
      // Get departure clean tasks
      const tasks =
        await this.multiUnitTasksService.getDepartureCleanTasksForMultiUnits(
          multiUnitIds,
          start,
          end,
        );
      // Get all cities from the multi-units
      // Get all cities from the multi-units
      const subUnitPromises = multiUnitIds.map((multiUnitId) =>
        this.multiUnitTasksService.getSubUnitsForMultiUnit(multiUnitId),
      );

      const allBreezewayUsers = await this.breezewayService.getBreezewayUsers();

      const subUnitsArrays = await Promise.all(subUnitPromises);
      const allSubUnits = subUnitsArrays.flat();

      // Get unique cities
      const uniqueCities = [...new Set(allSubUnits.map((item) => item.city))];

      if (tasks.length === 0) {
        return 'No departure clean tasks found for the specified date range and multi-units.';
      }

      // Separate tasks with and without assignments
      const noAssignments = tasks.filter(
        (item) => item.assignments.length === 0,
      );
      const withAssignments = tasks.filter(
        (item) => item.assignments.length > 0,
      );

      // Get city data and transform cleaner IDs
      const citiesFromService = await this.dataSource.query(
        'SELECT idcities, city, cleaner_instructions, cleaner_breezeaway_ids FROM cities',
      );

      const cleanersBasedOnCities = citiesFromService.map((city) => ({
        city: city.city,
        cleaner_instructions: city.cleaner_instructions,
        cleaner_breezeaway_ids: (city.cleaner_breezeaway_ids || '')
          .split(',')
          .filter((id) => id.trim() !== '')
          .map((id) => Number(id))
          .filter((id) => !isNaN(id)),
      }));

      // Get unique dates from all tasks
      const allDates = [...new Set(tasks.map((task) => task.scheduledDate))];

      // Create day-city combinations
      const dayCityCombinations = [];
      for (const date of allDates) {
        for (const city of uniqueCities) {
          dayCityCombinations.push({ date, city });
        }
      }

      // Fetch global cleaner instructions in parallel with other operations
      const cleanerPrompt =
        await this.aiInstructionService.getActiveCleanerInstructions('global');

      // Process each day-city combination using Promise.all
      const dayCityProcessingPromises = dayCityCombinations.map(
        async ({ date, city }) => {
          // Filter data for this specific day and city
          const dayCityNoAssignments = noAssignments.filter(
            (task) => task.city === city && task.scheduledDate === date,
          );
          const dayCityWithAssignments = withAssignments.filter(
            (task) => task.city === city && task.scheduledDate === date,
          );

          // Filter available users for this specific day
          const availableUsersForDay = this.filterAvailableUsersForDay(
            allBreezewayUsers,
            date,
          );
          // Create cleaner lookup map for this specific day
          const dayCleanerMap = new Map();
          availableUsersForDay.forEach((user) => {
            dayCleanerMap.set(user.id, {
              cleanerId: user.id,
              cleanerName: user.name || `${user.first_name} ${user.last_name}`,
            });
          });

          const cityCleaners = cleanersBasedOnCities.filter(
            (cleaner) => cleaner.city === city,
          );

          // Skip if no tasks for this day-city combination
          if (
            dayCityNoAssignments.length === 0 &&
            dayCityWithAssignments.length === 0
          ) {
            return {
              date,
              city,
              response: null,
              exists: false,
            };
          }

          // Skip if no tasks for this day-city combination
          // if (dayCityNoAssignments.length === 0) {
          //   return {
          //     date,
          //     city,
          //     response: null,
          //     exists: true,
          //   };
          // }

          // Filter city cleaners to only include available users for this day
          const availableCityCleaners = cityCleaners.map((cityCleaner) => {
            const tempCityCleaners = { ...cityCleaner };
            const cleaners = {
              availableCleaners: availableUsersForDay
                .filter((user) =>
                  tempCityCleaners.cleaner_breezeaway_ids.includes(user.id),
                )
                .map((user) => ({
                  id: user.id,
                  name: `${user.first_name} ${user.last_name}`,
                })),
            };
            delete tempCityCleaners.cleaner_breezeaway_ids;

            return {
              ...tempCityCleaners,
              ...cleaners,
            };
          });

          if (rawDataOnly) {
            // Return only the raw data, no AI call
            return {
              date,
              city,
              response: JSON.stringify({ assignments: [], messages: [] }),
              exists: true,
              dayCleanerMap,
            };
          }

          // Prepare data for AI processing for this day-city combination
          const aiPromptData = {
            unassignedTasks: dayCityNoAssignments.map((task) => ({
              scheduledDate: task.scheduledDate,
              city: task.city,
              unitId: task.unitId,
              bedrooms: task.bedrooms,
              bathrooms: task.bathrooms,
              buildingId: task.buildingId,
              breezewayTaskId: task.breezewayTaskId,
            })),
            existingAssignments: dayCityWithAssignments.flatMap((task) =>
              task.assignments.map((a) => ({
                cleanerId: a.cleanerId,
                date: task.scheduledDate,
                city: task.city,
                unitId: task.unitId,
                bedrooms: task.bedrooms,
                bathrooms: task.bathrooms,
                buildingId: task.buildingId,
                breezewayTaskId: task.breezewayTaskId,
              })),
            ),
            cityCleaners: availableCityCleaners,
          };

          const cleanerInstructions =
            cityCleaners?.[0]?.cleaner_instructions || '';

          const dynamicFields = {
            cleanerInstructions: cleanerInstructions,
          };

          const systemPrompt = [
            {
              role: 'system',
              content: queryParamMaker(cleanerPrompt || '', {
                ...dynamicFields,
              }),
            },
            {
              role: 'user',
              content: JSON.stringify(aiPromptData),
            },
          ] as ChatCompletionMessageParam[];

          let aiResponse;

          if (enableReasoning) {
            // Use reasoning model via direct API call
            const reasoningPayload = {
              model: 'o3',
              reasoning: { effort: reasoningEffort },
              input: systemPrompt,
            };

            console.log(
              `Starting OpenAI reasoning request for ${date}, ${city}`,
            );
            const startTime = Date.now();

            try {
              const response = await this.guestyService.fetchWithRetry(
                'https://api.openai.com/v1/responses',
                {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${keys.openAI.apiKey}`,
                },
                333, // 3 retries
                Math.floor(Math.random() * 1000), // 2 second delay between retries
                true, // throw errors
                'POST',
                reasoningPayload,
                undefined,
                300000,
              );

              const endTime = Date.now();
              console.log(
                `OpenAI reasoning request completed in ${endTime - startTime}ms for ${date}, ${city}`,
              );

              aiResponse = {
                output_text: response?.output?.[1].content?.[0]?.text,
              };
            } catch (error) {
              const endTime = Date.now();
              console.error(
                `OpenAI API request failed after ${endTime - startTime}ms:`,
                error.message,
              );
              throw new BadRequestException(
                'OpenAI API request failed after retries. Please try again.',
              );
            }
          } else {
            // Use regular chat completions
            aiResponse = await client.chat.completions.create({
              model: 'gpt-4.1',
              messages: systemPrompt,
              ...modelSettings,
              response_format: { type: 'json_object' },
            });
          }

          return {
            date,
            city,
            response: enableReasoning
              ? aiResponse.output_text
              : aiResponse.choices[0].message.content,
            exists: true,
            dayCleanerMap, // Include the day-specific cleaner map
          };
        },
      );

      // Wait for all day-city processing to complete
      const dayCityResults = await Promise.all(dayCityProcessingPromises);

      // Filter out empty results and combine all results
      const combinedResults = dayCityResults
        .filter((result) => result.exists)
        .map((result) => {
          let suggestions;
          try {
            suggestions = JSON.parse(result.response || `[]`);
          } catch (error) {
            console.error(
              'Failed to parse AI response for',
              result.date,
              result.city,
              error,
            );
            suggestions = { assignments: [], messages: [] };
          }

          // Update assignments with cleaner names using allBreezewayUsers
          const assignmentsWithNames =
            suggestions.assignments?.map((assignment) => {
              const cleanerInfo = allBreezewayUsers.find(
                (user) => user.id === assignment.cleanerId,
              );
              const reservation = tasks.find(
                (task) => task.breezewayTaskId === assignment.breezewayTaskId,
              )?.checkoutReservation;

              return {
                ...assignment,
                cleanerName:
                  cleanerInfo?.name ||
                  `${cleanerInfo?.first_name || ''} ${cleanerInfo?.last_name || ''}`.trim() ||
                  `Cleaner ${assignment.cleanerId}`,
                checkoutReservation: reservation,
              };
            }) || [];

          return {
            date: result.date,
            city: result.city,
            suggested: {
              ...suggestions,
              assignments: assignmentsWithNames,
              messages: suggestions.messages?.map((message) => {
                return {
                  ...message,
                  // Here reason is the message with cleaner ids replaced with names
                  reason: this.replaceCleanerIdsWithNames(
                    message.reason,
                    allBreezewayUsers,
                  ),
                };
              }),
            },
            unassignedTasks: noAssignments.filter(
              (task) =>
                task.city === result.city && task.scheduledDate === result.date,
            ),
            withAssignments: withAssignments.filter(
              (task) =>
                task.city === result.city && task.scheduledDate === result.date,
            ),
          };
        });

      return JSON.stringify(combinedResults);
    } catch (error) {
      console.error('Error generating cleaning task chat suggestion:', error);
      throw new BadRequestException(
        'Failed to generate cleaning task chat suggestion',
      );
    }
  }
}
