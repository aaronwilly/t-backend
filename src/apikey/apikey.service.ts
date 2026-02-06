import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { CreateApikeyDto } from './dto/create-apikey.dto';
import { InjectModel } from '@nestjs/mongoose';
import { ApiKey, ApiKeyDocument, ApiKeyNames } from './schemas/apikey.schema';
import { Model, Types } from 'mongoose';
import { UsersService } from 'src/users/users.service';
import { HostawayService } from 'src/pms/connectorServices/hostaway.service';
import { RentalsUnitedService } from 'src/pms/connectorServices/rentalsUnited.service';
import { GuestyService } from 'src/pms/connectorServices/guesty.service';
import { HttpService } from '@nestjs/axios';
import { User, UserDocument } from 'src/users/schemas/user.schema';
import { HyatusService } from 'src/pms/connectorServices/hyatus.service';
import { TeamService } from 'src/team/team.service';

@Injectable()
export class ApikeyService {
  constructor(
    @InjectModel(ApiKey.name, 'listings') private apikeyModel: Model<ApiKey>,
    @Inject(forwardRef(() => UsersService))
    private userService: UsersService,
    @Inject(forwardRef(() => TeamService))
    private teamService: TeamService,
    private hostawayService: HostawayService,
    private rentalsUnitedService: RentalsUnitedService,
    private guestyService: GuestyService,
    private hyatusService: HyatusService,
    private readonly httpService: HttpService,
  ) {}

  async addApiKeyByEmail(createApikeyDto: CreateApikeyDto, email: string) {
    const user = await this.userService.findUserByEmail({
      email,
    });

    if (!user) {
      throw new UnauthorizedException({
        message: 'User not found',
      });
    }

    // await this.deactivateAllKeys(email);
    if (createApikeyDto.name == ApiKeyNames.Hostaway) {
      const isAlreadyExists = await this.apikeyModel.findOne({
        hostawayAccountId: createApikeyDto.hostawayAccountId,
      });
      if (isAlreadyExists) {
        throw new BadRequestException('API key already exists');
      }
      const accessToken = await this.hostawayService.generateAccessToken(
        createApikeyDto.hostawayAccountId,
        createApikeyDto.hostawayApiKey,
      );

      // Encrypt the provided token and save in the database
      const encryptedToken = this.guestyService.encryptToken(accessToken);
      const encryptedHostawayApiKey = this.guestyService.encryptToken(
        createApikeyDto.hostawayApiKey,
      );

      const createdApikey = new this.apikeyModel({
        owner: user?._id,
        active: true,
        hostawayAccessToken: encryptedToken,
        hostawayAccountId: createApikeyDto.hostawayAccountId,
        hostawayApiKey: encryptedHostawayApiKey,
        name: createApikeyDto.name,
      });

      const savedApiKey = await createdApikey.save();

      // Add webhook for Hostaway
      await this.hostawayService.createUnifiedWebhook(accessToken, {
        isEnabled: 1,
        url: 'https://api.gptpricing.com/pms/webhook/hostaway',
        // alertingEmailAddress: 'alerts@example.com',
      });

      // Sync listings
      await this.hostawayService.syncListingsFromHostaway({
        accessToken,
        owner: user?._id,
        apiKey: savedApiKey,
      });
      // Sync reservations
      this.hostawayService.syncReservationsFromHostaway({
        accessToken,
        owner: user?._id,
        apiKey: savedApiKey?._id,
      });
      return {
        name: savedApiKey.name,
        owner: savedApiKey.owner,
        active: savedApiKey.active,
      };
    } else if (createApikeyDto.name == ApiKeyNames.RentalsUnited) {
      const isAlreadyExists = await this.apikeyModel.findOne({
        rentalsUnitedUsername: createApikeyDto.rentalsUnitedUsername,
      });
      if (isAlreadyExists) {
        throw new BadRequestException('API key already exists');
      }
      // Encrypt the provided token and save in the database
      const encryptedToken = this.guestyService.encryptToken(
        createApikeyDto.rentalsUnitedPassword,
      );
      const createdApikey = new this.apikeyModel({
        owner: user?._id,
        active: true,
        rentalsUnitedPassword: encryptedToken,
        rentalsUnitedUsername: createApikeyDto.rentalsUnitedUsername,
        name: createApikeyDto.name,
      });

      const savedApiKey = await createdApikey.save();

      // Sync listings
      // @Task: Implement syncListingsFromRentalsUnited
      // await this.rentalsUnitedService.syncListingsFromRentalsUnited({
      //   apiKey: savedApiKey,
      //   owner: user?._id,
      //   rentalsUnitedPassword: createApikeyDto.rentalsUnitedPassword,
      //   rentalsUnitedUsername: createApikeyDto.rentalsUnitedUsername,
      // });

      return {
        name: savedApiKey.name,
        owner: savedApiKey.owner,
        active: savedApiKey.active,
      };
    } else if (createApikeyDto.name == ApiKeyNames.Guesty) {
      // Get Guesty account ID from the provided guesty API token
      const guestyAccountID = await this.guestyService.getGuestyAccountId(
        createApikeyDto.guestyApiKey,
      );
      const isAlreadyExists = await this.apikeyModel.findOne({
        guestyAccountId: guestyAccountID,
      });
      if (isAlreadyExists) {
        throw new BadRequestException('API key already exists');
      }

      // Encrypt the provided token and save in the database
      const encryptedToken = this.guestyService.encryptToken(
        createApikeyDto.guestyApiKey,
      );
      const createdApikey = new this.apikeyModel({
        owner: user?._id,
        active: true,
        guestyApiToken: encryptedToken,
        name: createApikeyDto.name,
        guestyAccountId: guestyAccountID,
      });

      const savedApiKey = await createdApikey.save();

      // Retrieve the decrypted token from the database
      const decryptedToken = await this.guestyService.getDecryptedToken(
        createApikeyDto.name,
      );

      // Sync listings and reservations using the decrypted token
      await this.guestyService.syncListingsFromGuesty({
        apiKey: savedApiKey,
        owner: user?._id,
        accessToken: decryptedToken,
      });

      this.guestyService.syncReservationsFromGuesty({
        apiKey: savedApiKey,
        owner: user?._id,
        accessToken: decryptedToken,
      });

      // Update guesty sub unit count
      this.guestyService.subUnitCountUpdate({
        owner: user?._id,
        apiKey: savedApiKey,
      });

      // Update city and country
      this.guestyService.updateCityAndCountry({
        owner: user?._id,
        apiKey: savedApiKey,
      });

      // Update calendar blocks
      this.guestyService.updateMultiCalendarBlocks({
        owner: user?._id,
        apiKey: savedApiKey,
        accessToken: decryptedToken,
      });

      return {
        name: savedApiKey.name,
        owner: savedApiKey.owner,
        active: savedApiKey.active,
      };
    } else {
      throw new BadRequestException('Invalid API key name');
    }
  }

  async findAllKeyByEmail({ email }: { email: string }): Promise<ApiKey[]> {
    const user = await this.userService.findUserByEmail({
      email,
    });

    if (!user) {
      throw new UnauthorizedException({
        message: 'User not found',
      });
    }

    // Check if user is a member of a team
    const team = await this.teamService.getUserTeam(user._id.toString());

    // If user is a team member, get the owner's API keys
    if (team) {
      const ownerApiKeys = await this.apikeyModel
        .find(
          {
            owner: (team.owner as any)._id,
            active: true,
          },
          {
            name: 1,
            active: 1,
            owner: 1,
          },
        )
        .sort({ createdAt: -1 })
        .exec();

      return ownerApiKeys;
    }

    // If user is not a team member, get their own API keys
    const apiKeys = await this.apikeyModel
      .find(
        {
          owner: user?._id,
        },
        {
          name: 1,
          active: 1,
          owner: 1,
        },
      )
      .sort({ createdAt: -1 })
      .exec();

    return apiKeys;
  }

  async removeApiKey(id: string, email: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid API key ID format');
    }

    const user = await this.userService.findUserByEmail({
      email,
    });

    if (!user) {
      throw new UnauthorizedException({
        message: 'User not found',
      });
    }
    const result = await this.apikeyModel.deleteOne({
      _id: id,
      owner: user?._id,
    });

    const deleted = result.deletedCount > 0;
    if (deleted) {
      return true;
    } else {
      throw new NotFoundException('API key not found');
    }
  }

  private async validateAndGetApiKey(
    id: string,
    email: string,
  ): Promise<{ user: User; apiKey: ApiKeyDocument }> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid API key ID format');
    }

    const user = await this.userService.findUserByEmail({ email });
    if (!user) {
      throw new UnauthorizedException({ message: 'User not found' });
    }

    const apiKey = await this.apikeyModel.findOne({ _id: id, owner: user._id });
    if (!apiKey) {
      throw new NotFoundException('API key not found');
    }

    return { user, apiKey };
  }

  private async performServiceSync(
    apiKey: ApiKeyDocument,
    user: UserDocument,
  ): Promise<void> {
    if (apiKey.name === ApiKeyNames.Hostaway) {
      const decryptedToken = await this.guestyService.getDecryptedToken(
        ApiKeyNames.Hostaway,
        apiKey.hostawayAccessToken,
      );
      await this.hostawayService.syncListingsFromHostaway({
        accessToken: decryptedToken,
        owner: user._id,
        apiKey,
      });
      this.hostawayService.syncReservationsFromHostaway({
        accessToken: decryptedToken,
        owner: user._id,
        apiKey: apiKey?._id,
      });
      this.guestyService.subUnitCountUpdate({ owner: user._id, apiKey });
      this.guestyService.updateCityAndCountry({ owner: user._id, apiKey });
    } else if (apiKey.name === ApiKeyNames.Guesty) {
      const decryptedToken = await this.guestyService.getDecryptedToken(
        apiKey.name,
      );
      await this.guestyService.syncListingsFromGuesty({
        apiKey,
        owner: user._id,
        accessToken: decryptedToken,
      });
      this.guestyService.syncReservationsFromGuesty({
        apiKey: apiKey?._id,
        owner: user._id,
        accessToken: decryptedToken,
      });
      this.guestyService.subUnitCountUpdate({ owner: user._id, apiKey });
      this.guestyService.updateCityAndCountry({ owner: user._id, apiKey });
    } else if (apiKey.name === ApiKeyNames.RentalsUnited) {
      const decryptedToken = await this.guestyService.getDecryptedToken(
        ApiKeyNames.RentalsUnited,
        apiKey.rentalsUnitedPassword,
      );
      await this.hyatusService.getListings({
        apiKey: apiKey?._id,
        owner: user._id,
        rentalsUnitedPassword: decryptedToken,
        rentalsUnitedUsername: apiKey.rentalsUnitedUsername,
      });
      this.hyatusService.syncReservationsFromHyatus({
        apiKey: apiKey?._id,
        owner: user._id,
      });
      this.guestyService.subUnitCountUpdate({ owner: user._id, apiKey });
      this.guestyService.updateCityAndCountry({ owner: user._id, apiKey });
    }
  }

  async toggleApiKeyActivation(id: string, email: string): Promise<boolean> {
    const {
      // user,
      apiKey,
    } = await this.validateAndGetApiKey(id, email);

    apiKey.active = !apiKey.active;
    await apiKey.save();

    // if (apiKey.active) {
    //   await this.performServiceSync(apiKey, user as UserDocument);
    // }

    return apiKey.active;
  }

  async resyncApiKey(id: string, email: string): Promise<boolean> {
    const { user, apiKey } = await this.validateAndGetApiKey(id, email);

    await this.performServiceSync(apiKey, user as UserDocument);

    return true;
  }

  async deactivateAllKeys(email: string): Promise<boolean> {
    const user = await this.userService.findUserByEmail({
      email,
    });

    if (!user) {
      throw new UnauthorizedException({
        message: 'User not found',
      });
    }

    const result = await this.apikeyModel.updateMany(
      {
        owner: user?._id,
      },
      {
        active: false,
      },
    );

    return result.modifiedCount > 0;
  }

  async activePms(email: string, ownerIds?: string[]) {
    const user = await this.userService.findUserByEmail({
      email,
    });

    if (!user && !ownerIds) {
      throw new UnauthorizedException({
        message: 'User not found',
      });
    }

    // Check if user is a member of a team
    const team = await this.teamService.getUserTeam(user._id.toString());

    // If user is a team member, get the owner's API keys
    if (team) {
      const result = await this.apikeyModel.find({
        owner: (team.owner as any)._id,
        active: true,
      });
      return result;
    }

    // If user is not a team member, get their own API keys or specified owner IDs
    const result = await this.apikeyModel.find({
      owner: user?._id || {
        $in: ownerIds,
      },
      active: true,
    });
    return result;
  }
}
