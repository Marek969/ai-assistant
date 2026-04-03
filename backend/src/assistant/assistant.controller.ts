import { Body, Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { EmailVerifiedGuard } from '../auth/email-verified.guard';
import { ChatAssistantDto } from './dto/chat-assistant.dto';
import { AssistantService } from './assistant.service';

@Controller('assistant')
@UseGuards(JwtAuthGuard, EmailVerifiedGuard)
export class AssistantController {
  constructor(private readonly assistantService: AssistantService) {}

  @Get('session/:sessionId')
  getSession(@Req() req, @Param('sessionId') sessionId: string) {
    return this.assistantService.getSessionState(req.user.id, sessionId);
  }

  @Post('chat')
  chat(@Req() req, @Body() body: ChatAssistantDto) {
    return this.assistantService.chat(req.user.id, body.message, body.sessionId, body.responseMode || 'concise');
  }

  @Delete('session/:sessionId')
  resetSession(@Req() req, @Param('sessionId') sessionId: string) {
    return this.assistantService.resetSession(req.user.id, sessionId);
  }
}