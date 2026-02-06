import { Injectable } from '@nestjs/common';
import { ZendeskListingService } from '../zendesk-listing/zendesk-listing.service';
import { ZendeskItemsService } from '../zendesk-items/zendesk-items.service';
import { FactService } from '../zendesk-facts/services/fact.service';
import { TasksService } from '../tasks/tasks.service';
import { ZendeskReservationsService } from '../zendesk-reservation/zendesk-reservation.service';
import { ZendeskFactsService } from 'src/zendesk-facts/zendesk-facts.service';
import { MenuService } from '../menu/menu.service';

export interface UniversalSearchResult {
  type: 'listing' | 'item' | 'fact' | 'task' | 'reservation' | 'menu';
  id: string;
  title: string;
  description?: string;
  url: string;
  metadata?: Record<string, any>;
  category?: string; // For menu items
}

export interface UniversalSearchResponse {
  results: UniversalSearchResult[];
  total: number;
  resultsByType: {
    listings: UniversalSearchResult[];
    items: UniversalSearchResult[];
    facts: UniversalSearchResult[];
    tasks: UniversalSearchResult[];
    reservations: UniversalSearchResult[];
    menus?: UniversalSearchResult[];
  };
}

// Navigation menu data for searching
const navigationData = [
  // Core Operations
  {
    title: 'Reservations',
    url: '/dashboard/reservations',
    category: 'Core Operations',
    description: 'Manage all reservations and bookings',
  },
  {
    title: 'Today Reports',
    url: '/dashboard/handover-report',
    category: 'Core Operations',
    description: 'View daily handover reports and shift summaries',
  },
  {
    title: 'Apartment Overview',
    url: '/dashboard/apartment',
    category: 'Core Operations',
    description: 'View apartment details and status',
  },
  {
    title: 'Create Reservation',
    url: '/dashboard/reservation/create',
    category: 'Core Operations',
    description: 'Create new reservations',
  },
  {
    title: 'Modify Reservation',
    url: '/dashboard/reservation/modify',
    category: 'Core Operations',
    description: 'Edit existing reservations',
  },
  {
    title: 'Multicalendar',
    url: '/dashboard/multicalendar',
    category: 'Core Operations',
    description: 'Multi-property calendar view',
  },

  // Property Management
  {
    title: 'Building Portal',
    url: '/dashboard/building-portal',
    category: 'Property Management',
    description: 'Manage buildings and properties',
  },
  {
    title: 'Listings',
    url: '/dashboard/listings',
    category: 'Property Management',
    description: 'Manage property listings',
  },
  {
    title: 'Cities',
    url: '/dashboard/cities',
    category: 'Property Management',
    description: 'Manage city information',
  },

  // KeyCafe Management
  {
    title: 'Keycafe',
    url: '/dashboard/keycafe',
    category: 'KeyCafe Management',
    description: 'Manage key access and distribution',
  },
  {
    title: 'Key Internal Mapping',
    url: '/dashboard/apartment/key-mapping',
    category: 'KeyCafe Management',
    description: 'Map keys to apartments',
  },
  {
    title: 'Building-Box Mapping',
    url: '/dashboard/building-box-mapping',
    category: 'KeyCafe Management',
    description: 'Map buildings to key boxes',
  },

  // Items Management
  {
    title: 'Items',
    url: '/dashboard/items',
    category: 'Items Management',
    description: 'Manage inventory and items',
  },

  // User Management
  {
    title: 'Users',
    url: '/dashboard/users',
    category: 'User Management',
    description: 'Manage user accounts',
  },
  {
    title: 'Users Management',
    url: '/dashboard/user-management',
    category: 'User Management',
    description: 'Advanced user management',
  },
  {
    title: "Who's Online",
    url: '/dashboard/who-is-online',
    category: 'User Management',
    description: 'View currently active users',
  },

  // Financial Management
  {
    title: 'Payments',
    url: '/dashboard/payments',
    category: 'Financial Management',
    description: 'View and manage payments',
  },
  {
    title: 'Payments Due',
    url: '/dashboard/payments-due',
    category: 'Financial Management',
    description: 'Track outstanding payments',
  },
  {
    title: 'Guest Claims',
    url: '/dashboard/guest-claims',
    category: 'Financial Management',
    description: 'Manage guest claims and reimbursements',
  },

  // Knowledge Base
  {
    title: 'Facts',
    url: '/dashboard/facts',
    category: 'Knowledge Base',
    description: 'Manage facts and knowledge',
  },
  {
    title: 'Categories',
    url: '/dashboard/facts/categories',
    category: 'Knowledge Base',
    description: 'Organize fact categories',
  },
  {
    title: 'Search Facts',
    url: '/dashboard/facts/search',
    category: 'Knowledge Base',
    description: 'Search through facts and knowledge base',
  },

  // Tools & Utilities
  {
    title: 'Tasks',
    url: '/dashboard/tasks',
    category: 'Tools & Utilities',
    description: 'Manage tasks and workflows',
  },
  {
    title: 'Logs',
    url: '/dashboard/logs',
    category: 'Tools & Utilities',
    description: 'View system logs and activities',
  },

  // Configuration
  {
    title: 'Add-ons Management',
    url: '/dashboard/addons',
    category: 'Configuration',
    description: 'Manage add-ons and extensions',
  },

  // AI Assistant
  {
    title: 'Cleaning Suggestions',
    url: '/dashboard/cleaning-suggestions',
    category: 'AI Assistant',
    description: 'AI-powered cleaning recommendations',
  },
  {
    title: 'Zendesk AI Assistant',
    url: '/chatbots/zendesk-chatbot-assistant',
    category: 'AI Assistant',
    description: 'Zendesk integration assistant',
  },
  {
    title: 'Edit AI Prompts',
    url: '/dashboard/ai-prompts',
    category: 'AI Assistant',
    description: 'Manage AI prompt templates',
  },

  // Other
  {
    title: 'Friends & Family Reservations',
    url: '/dashboard/friends-family-reservations',
    category: 'Other',
    description: 'Special reservation management',
  },
];

@Injectable()
export class SearchService {
  constructor(
    private readonly listingService: ZendeskListingService,
    private readonly itemsService: ZendeskItemsService,
    private readonly factService: FactService,
    private readonly tasksService: TasksService,
    private readonly zendeskFactsService: ZendeskFactsService,
    private readonly reservationsService: ZendeskReservationsService,
    private readonly menuService: MenuService,
  ) {}

  async universalSearch(
    query: string,
    limit: number = 50,
    includeFacts: boolean = false,
    includeTasks: boolean = false,
    lazyLoadFacts: boolean = false,
    lazyLoadTasks: boolean = false,
    status?: string,
  ): Promise<UniversalSearchResponse> {
    if (!query.trim()) {
      return {
        results: [],
        total: 0,
        resultsByType: {
          listings: [],
          items: [],
          facts: [],
          tasks: [],
          reservations: [],
          menus: [],
        },
      };
    }
    // Perform fast searches; conditionally include tasks/facts based on lazy load flags
    const [listings, items, tasks, reservations, facts] = await Promise.all([
      this.searchListings(query, Math.ceil(limit / 5)),
      this.searchItems(query, Math.ceil(limit / 5)),
      lazyLoadTasks
        ? this.searchTasks(query, Math.ceil(limit / 5), false)
        : this.searchTasks(query, Math.ceil(limit / 5), includeTasks),
      this.searchReservations(query, Math.ceil(limit / 5), status),
      // this.searchMenus(query, Math.ceil(limit / 5)),
      lazyLoadFacts
        ? this.searchFacts(query, false)
        : this.searchFacts(query, includeFacts),
    ]);

    const allResults = [
      ...listings,
      ...reservations,
      ...items,
      ...tasks,
      ...facts,
    ];

    return {
      results: allResults.slice(0, limit),
      total: allResults.length,
      resultsByType: {
        listings,
        items,
        facts,
        tasks,
        reservations,
      },
    };
  }

  private async searchListings(
    query: string,
    limit: number,
  ): Promise<UniversalSearchResult[]> {
    try {
      const results = await this.listingService.findListings({
        search: query,
        limit,
        page: 1,
      });
      const listings = results.data || [];
      return listings.map((listing) => ({
        type: 'listing' as const,
        id: listing.externalListingId?.toString() || '',
        title: listing.name || 'Unnamed Listing',
        description: `${listing.address.city || 'Unknown City'} - ${typeof listing.address === 'string' ? listing.address : listing.address?.street || 'Unknown Address'}`,
        url: `/dashboard/l/${listing.externalListingId}/property`,
        metadata: {
          city: listing.address.city,
          propertyId: listing.externalListingId,
          multiunitId: listing.multiunit_id,
          buildingName: listing.buildingName,
        },
      }));
    } catch (error) {
      console.error('Error searching listings:', error);
      return [];
    }
  }

  private async searchItems(
    query: string,
    limit: number,
  ): Promise<UniversalSearchResult[]> {
    try {
      const results = await this.itemsService.findItems({
        search: query,
        limit,
        page: 1,
      });

      return results.items.map((item) => ({
        type: 'item' as const,
        id: item.id?.toString() || '',
        title: item.name || 'Unnamed Item',
        description: item.description,
        url: `/dashboard/items?search=${encodeURIComponent(query)}`,
        metadata: {
          category: item.category,
          tags: item.tags,
          item_parent: item.item_parent,
        },
      }));
    } catch (error) {
      console.error('Error searching items:', error);
      return [];
    }
  }

  private async searchFacts(
    query: string,
    useVectorSearch: boolean = false,
  ): Promise<UniversalSearchResult[]> {
    try {
      if (useVectorSearch) {
        // Use vector search when facts button is selected
        const response = await fetch(
          `https://fast.gptpricing.com/facts/universal-search?prompt=${encodeURIComponent(query)}&count=3`,
          {
            method: 'POST',
            headers: {
              accept: 'application/json',
              'accept-language': 'en-US,en;q=0.9,bn;q=0.8',
              'content-type': 'application/json',
              origin: 'https://fast.gptpricing.com',
              referer: 'https://fast.gptpricing.com/docs',
              'user-agent':
                'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36',
              cookie:
                'access_token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJtaWNoYWVsb3J0QGh5YXR1cy5jb20iLCJ1c2VybmFtZSI6IlN1cGVybWFuIiwicm9sZSI6InByZXNlbnRlciIsImlkIjoiNjdlMzM4NjM3ZTY2NjRiNjg5Zjg5YjJiIiwiaWF0IjoxNzU1NTE5OTE1LCJleHAiOjE3NTU3NzkxMTV9.6lW7rw1eI-igDTXj9ZCWg5eAKiHcNTVWEFZTBXVRo8Q',
            },
            body: JSON.stringify({}),
          },
        );

        if (!response.ok) {
          throw new Error(`API request failed: ${response.status}`);
        }

        const data = await response.json();

        if (!data.success || !data.result || !Array.isArray(data.result)) {
          return [];
        }

        // Sort by score (highest first) and map the API response to UniversalSearchResult format
        const sortedResults = [...data.result].sort((a: any, b: any) => {
          const scoreA = parseFloat(a.score) || 0;
          const scoreB = parseFloat(b.score) || 0;
          return scoreB - scoreA; // Descending order (highest score first)
        });

        return sortedResults.map((fact: any) => {
          // Get the first answer content for description
          const firstAnswer =
            fact.answer && Array.isArray(fact.answer) && fact.answer.length > 0
              ? fact.answer[0].content
              : 'No answer available';

          return {
            type: 'fact' as const,
            id: fact.questionId || `external-fact-${Date.now()}`,
            title: fact.question || query,
            description: firstAnswer,
            url: `/dashboard/facts/${fact.questionId}`,
            metadata: {
              source: 'external-api',
              query: query,
              score: fact.score,
              answerCount: fact.answer ? fact.answer.length : 0,
              levels: fact.answer ? fact.answer.map((a: any) => a.level) : [],
              cityIds: fact.answer
                ? fact.answer.flatMap((a: any) => a.city_ids || [])
                : [],
              buildingIds: fact.answer
                ? fact.answer.flatMap((a: any) => a.building_ids || [])
                : [],
              multiUnitIds: fact.answer
                ? fact.answer.flatMap((a: any) => a.multi_unit_ids || [])
                : [],
              timestamp: new Date().toISOString(),
            },
          };
        });
      } else {
        // Use regular findAll search when facts button is not selected
        const factsResult = await this.factService.findAll(
          { search: query },
          { page: 1, limit: 3, sortBy: 'created_at', sortOrder: 'DESC' },
        );
        return factsResult.data.map((fact) => {
          // Get the first answer content for description
          const firstAnswer =
            fact.answers &&
            Array.isArray(fact.answers) &&
            fact.answers.length > 0
              ? fact.answers[0].content
              : 'No answer available';

          return {
            type: 'fact' as const,
            id: fact._id?.toString() || `fact-${Date.now()}`,
            title: fact.title || query,
            description: firstAnswer,
            url: `/dashboard/facts/${fact._id}`,
            metadata: {
              source: 'database',
              query: query,
              categories: fact.categories || [],
              priority: fact.priority,
              status: fact.status,
              answerCount: fact.answers ? fact.answers.length : 0,
              timestamp: new Date().toISOString(),
            },
          };
        });
      }
    } catch (error) {
      console.error('Error searching facts:', error);
      return [];
    }
  }

  private async searchTasks(
    query: string,
    limit: number,
    useVectorSearch: boolean = false,
  ): Promise<UniversalSearchResult[]> {
    try {
      if (useVectorSearch) {
        // Use vector search when tasks button is selected
        const vectorResult = await this.tasksService.vectorSearchTasks(
          query,
          limit,
        );
        if (
          !vectorResult.success ||
          !vectorResult.result ||
          vectorResult.result.length === 0
        ) {
          return [];
        }

        // Sort by score (highest first) and map to UniversalSearchResult format
        const sortedResults = [...vectorResult.result].sort(
          (a: any, b: any) => {
            const scoreA = parseFloat(a.score) || 0;
            const scoreB = parseFloat(b.score) || 0;
            return scoreB - scoreA; // Descending order (highest score first)
          },
        );

        return sortedResults.map((task: any) => ({
          type: 'task' as const,
          id: task.id?.toString() || '',
          title: task.name || task.description || 'Unnamed Task',
          description: task.description,
          url: `/dashboard/tasks/${task.id}`,
          metadata: {
            status: task.status,
            priority: task.priority,
            category: task.category,
            subcategory: task.subcategory,
            score: task.score,
            source: 'vector-search',
          },
        }));
      } else {
        // Use regular universal search when tasks button is not selected
        const results = await this.tasksService.findTasksUniversalSearch({
          search: query,
          limit,
          page: 1,
        });

        return results.tasks.map((task) => ({
          type: 'task' as const,
          id: task.id?.toString() || '',
          title: task.name || task.description || 'Unnamed Task',
          description: task.description,
          url: `/dashboard/tasks/${task.id}`,
          metadata: {
            status: task.status,
            priority: task.priority,
            category: task.category,
            subcategory: task.subcategory,
            source: 'database',
          },
        }));
      }
    } catch (error) {
      console.error('Error searching tasks:', error);
      return [];
    }
  }

  private async searchReservations(
    query: string,
    limit: number,
    status?: string,
  ): Promise<UniversalSearchResult[]> {
    try {
      const results = await this.reservationsService.getReservations({
        search: query,
        limit,
        page: 1,
        user_id: undefined, // Optional parameter for filtering by user
        losMin: 1,
        losMax: 730,
        showOnly: status, // Pass status as showOnly parameter
      });
      return results.data.map((reservation) => ({
        type: 'reservation' as const,
        id: reservation.reservationId?.toString() || '',
        title:
          `${reservation.name || ''} ${reservation.sur_name || ''}`.trim() ||
          'Unnamed Reservation',
        description: `${reservation.propertyId || 'Unknown Property'} • ${reservation.dateFrom} - ${reservation.dateTo} • Status: ${reservation.reservation_status || 'N/A'}`,
        url: `/dashboard/reservations/${reservation.reservationId}`,
        metadata: {
          channel: reservation.channel,
          property: reservation.propertyId,
          checkin: reservation.dateFrom,
          checkout: reservation.dateTo,
          status: reservation.reservation_status,
        },
      }));
    } catch (error) {
      console.error('Error searching reservations:', error);
      return [];
    }
  }

  private async searchMenus(
    query: string,
    limit: number,
  ): Promise<UniversalSearchResult[]> {
    try {
      const menus = await this.menuService.searchMenus(query, limit);
      const results = menus.map((item) => ({
        type: 'menu' as const,
        id: (item as any)._id.toString(),
        title: item.title,
        description: item.description,
        url: item.url,
        category: item.category,
        metadata: {
          category: item.category,
          order: item.order,
        },
      }));

      return results;
    } catch (error) {
      console.error('Error searching menus:', error);
      // Fallback to hardcoded data if database fails
      const searchQuery = query.toLowerCase();
      const results = navigationData
        .filter(
          (item) =>
            item.title.toLowerCase().includes(searchQuery) ||
            item.category.toLowerCase().includes(searchQuery) ||
            item.description.toLowerCase().includes(searchQuery),
        )
        .slice(0, limit)
        .map((item) => ({
          type: 'menu' as const,
          id: item.url,
          title: item.title,
          description: item.description,
          url: item.url,
          category: item.category,
          metadata: {
            category: item.category,
          },
        }));

      return results;
    }
  }
}
