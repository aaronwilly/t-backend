import { Prop, Schema, SchemaFactory, Virtual } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type RequestDemoFormDocument = HydratedDocument<RequestDemoForm>;

@Schema({ timestamps: true }) // Enables timestamps
export class RequestDemoForm {
  @Prop({
    required: true,
  })
  firstName: string;

  @Prop({
    required: true,
  })
  lastName: string;

  @Prop({
    required: true,
  })
  email: string;

  @Prop({
    required: false,
  })
  company: string;

  @Prop({
    required: false,
  })
  message: string;

  @Prop({
    required: true,
    default: false,
  })
  approved: boolean;

  @Virtual({
    get: function (this: RequestDemoForm) {
      return `${this.firstName} ${this.lastName}`;
    },
  })
  fullName: string;

  @Prop({
    required: true,
    enum: [
      'ONLY_APARTMENTS',
      'MOSTLY_APARTMENTS',
      'ONLY_HOMES',
      'MOSTLY_HOMES',
    ],
  })
  focus: string;

  @Prop({
    required: false,
    default: null,
  })
  multiUnit: boolean;
}

export const RequestDemoFormSchema =
  SchemaFactory.createForClass(RequestDemoForm);
