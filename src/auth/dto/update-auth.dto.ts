import { PartialType } from '@nestjs/swagger';
import { LoginRequestDto } from './login-request.dto';

export class UpdateAuthDto extends PartialType(LoginRequestDto) {}
