import { RequestDemoFormDto } from '../dto/request-demo-form.dto';
import { BadRequestException, Injectable } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';
import { keys } from 'src/configs/keys';
import { InjectModel } from '@nestjs/mongoose';
import { RequestDemoForm } from '../schemas/request-demo-form.schema';
import { Model } from 'mongoose';
import { Resend } from 'resend';
import { User } from 'src/users/schemas/user.schema';
import { getEmailTemplates } from 'src/sanity/queries';
import { queryParamMaker } from 'src/helpers/queryParamMaker';

const resend = new Resend(keys.resendApiKey);

@Injectable()
export class RequestDemoFormService {
  constructor(
    private httpService: HttpService,
    @InjectModel(RequestDemoForm.name, 'listings')
    private requestDemoFormModel: Model<RequestDemoForm>,
    @InjectModel(User.name, 'listings') private userModel: Model<User>,
  ) {}
  async createRequestDemoForm(requestDemoFormDto: RequestDemoFormDto) {
    // Validate the captcha
    const captchaResponse = await this.validateCaptcha(
      keys.googleCaptchaSecret,
      requestDemoFormDto.captchaValue,
    );

    if (!captchaResponse) {
      throw new BadRequestException('Invalid captcha');
    }

    // Save the form to the database
    const requestDemoForm = new this.requestDemoFormModel({
      ...requestDemoFormDto,
    });
    await requestDemoForm.save();
    const userEmail = await getEmailTemplates('Request Demo User Email');
    const adminEmail = await getEmailTemplates('Request Demo Admin Email');

    const dynamicFields = {
      ...requestDemoFormDto,
      multiUnit: requestDemoForm.multiUnit ? 'Yes' : 'No',
      approveUrl: `${keys.baseUrl}/forms/approve-request-demo?email=${requestDemoFormDto.email}&secret=${keys.gptPricingAdminSecret}`,
    };

    // Mail back the user
    await resend.emails.send({
      from: 'GPT Pricing <onboarding@updates.gptpricing.com>',
      to: [requestDemoFormDto.email],
      subject: userEmail[0].subject,
      html: queryParamMaker(userEmail[0].html.code, {
        ...dynamicFields,
      }),
    });

    const findAdminEmail = await this.userModel.findOne({
      role: 'presenter',
    });

    // Notify the admin
    await resend.emails.send({
      from: 'GPT Pricing <onboarding@updates.gptpricing.com>',
      to: [findAdminEmail.email],
      subject: adminEmail[0].subject,
      html: queryParamMaker(adminEmail[0].html.code, {
        ...dynamicFields,
      }),
    });
  }

  async approveRequestDemoForm(email: string) {
    const requestDemoForm = await this.requestDemoFormModel.findOne({
      email,
    });
    if (!requestDemoForm) {
      throw new BadRequestException('Form not found');
    }
    const userEmail = await getEmailTemplates('Approved Demo User Email');

    const dynamicFields = {
      fullName: requestDemoForm.fullName,
      email: requestDemoForm.email,
      company: requestDemoForm.company,
    };

    // Mail back the user
    await resend.emails.send({
      from: 'GPT Pricing <onboarding@updates.gptpricing.com>',
      to: [email],
      subject: userEmail[0].subject,
      html: queryParamMaker(userEmail[0].html.code, {
        ...dynamicFields,
      }),
    });
    requestDemoForm.approved = true;
    await requestDemoForm.save();
    return 'Form approved';
  }

  async validateCaptcha(secret_key: string, response_key: string) {
    const url = `https://www.google.com/recaptcha/api/siteverify?secret=${secret_key}&response=${response_key}`;

    try {
      const response = await firstValueFrom(
        this.httpService.get(url, {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
        }),
      );
      return response?.data?.success;
    } catch (error) {
      throw new BadRequestException(error.response.data);
    }
  }
}
