import { IsEmail, IsString } from 'class-validator';

export class CreateBuildingUserDto {
  @IsEmail()
  email: string;

  @IsString()
  password: string;

  @IsString()
  building: string;
}
