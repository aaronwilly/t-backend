import { Injectable } from '@nestjs/common';
import { CreateZendeskCommentDto } from './dto/create-zendesk-comment.dto';
import { UpdateZendeskCommentDto } from './dto/update-zendesk-comment.dto';

@Injectable()
export class ZendeskCommentsService {
  create(createZendeskCommentDto: CreateZendeskCommentDto) {
    console.log(createZendeskCommentDto);
    return 'This action adds a new zendeskComment';
  }

  async findAll() {
    return `OK`;
  }

  findOne(id: number) {
    return `This action returns a #${id} zendeskComment`;
  }

  update(id: number, updateZendeskCommentDto: UpdateZendeskCommentDto) {
    console.log(updateZendeskCommentDto);
    return `This action updates a #${id} zendeskComment`;
  }

  remove(id: number) {
    return `This action removes a #${id} zendeskComment`;
  }
}
