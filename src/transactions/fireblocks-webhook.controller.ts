import { Body, Controller, Headers, HttpCode, HttpStatus, Post, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { TransactionsService } from './transactions.service';

@Controller('webhooks/fireblocks')
export class FireblocksWebhookController {
  constructor(
    private readonly config: ConfigService,
    private readonly transactions: TransactionsService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async receive(
    @Body() body: Record<string, unknown>,
    @Headers('x-webhook-signature') signature?: string,
  ) {
    this.verifySignature(body, signature);
    const providerId = String(body.id ?? body.transaction_id ?? '');
    const rawStatus = String(body.status ?? '').toUpperCase();
    const map = {
      COMPLETED: 'COMPLETED',
      FAILED: 'FAILED',
      BLOCKED: 'BLOCKED',
      PENDING: 'PENDING',
    } as const;
    if (!providerId || !(rawStatus in map)) {
      return { received: true, ignored: true };
    }
    await this.transactions.applyProviderStatus(
      providerId,
      map[rawStatus as keyof typeof map],
      body,
    );
    return { received: true };
  }

  private verifySignature(body: Record<string, unknown>, signature?: string) {
    const secret = this.config.get<string>('FIREBLOCKS_WEBHOOK_SECRET');
    if (!secret) throw new UnauthorizedException('Webhook secret is not configured');
    if (!signature) throw new UnauthorizedException('Missing webhook signature');
    const expected = createHmac('sha256', secret).update(JSON.stringify(body)).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Invalid webhook signature');
    }
  }
}
