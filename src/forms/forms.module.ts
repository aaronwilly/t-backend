import { Module } from '@nestjs/common';
import { FormsController } from './forms.controller';
import { RequestDemoFormService } from './formsService/request-demo-form.service';
import { HttpModule } from '@nestjs/axios';
import { MongooseModule } from '@nestjs/mongoose';
import {
  RequestDemoForm,
  RequestDemoFormSchema,
} from './schemas/request-demo-form.schema';
import { User, UserSchema } from 'src/users/schemas/user.schema';

@Module({
  imports: [
    HttpModule.register({
      timeout: 5000,
      maxRedirects: 5,
    }),
    MongooseModule.forFeature(
      [
        { name: RequestDemoForm.name, schema: RequestDemoFormSchema },
        { name: User.name, schema: UserSchema },
      ],
      'listings',
    ),
  ],
  controllers: [FormsController],
  providers: [RequestDemoFormService],
})
export class FormsModule {}
