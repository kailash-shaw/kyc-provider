import { KycEventsProcessor } from './kyc-events.processor';
import { KycEvent } from '../database/entities/kyc-event.entity';
import { KycService } from './kyc.service';

describe('KycEventsProcessor', () => {
  let processor: KycEventsProcessor;
  let eventsRepo: jest.Mocked<any>;
  let kycService: jest.Mocked<KycService>;

  const makeJob = (eventId: string) => ({ data: { eventId } } as any);

  beforeEach(() => {
    eventsRepo = {
      findOne: jest.fn(),
      save: jest.fn(),
    };
    kycService = {
      updateInvestorStatus: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<KycService>;
    processor = new KycEventsProcessor(eventsRepo, kycService);
  });

  it('marks the event as processed after a successful investor status update', async () => {
    const event = { id: 'evt-1', investorId: 'inv-1', newStatus: 'approved', processingStatus: 'received' } as KycEvent;
    eventsRepo.findOne.mockResolvedValue(event);
    eventsRepo.save.mockResolvedValue(event);

    await processor.process(makeJob('evt-1'));

    expect(kycService.updateInvestorStatus).toHaveBeenCalledWith('inv-1', 'approved');
    expect(eventsRepo.save).toHaveBeenCalledWith(expect.objectContaining({ processingStatus: 'processed' }));
  });

  it('does nothing when the event has already been processed (idempotent worker)', async () => {
    const event = { id: 'evt-2', processingStatus: 'processed' } as KycEvent;
    eventsRepo.findOne.mockResolvedValue(event);

    await processor.process(makeJob('evt-2'));

    expect(kycService.updateInvestorStatus).not.toHaveBeenCalled();
  });

  it('does nothing when the event is not found', async () => {
    eventsRepo.findOne.mockResolvedValue(null);
    await processor.process(makeJob('evt-missing'));
    expect(kycService.updateInvestorStatus).not.toHaveBeenCalled();
  });

  it('marks event as failed and rethrows when investor status update fails', async () => {
    const event = { id: 'evt-3', investorId: 'inv-3', newStatus: 'rejected', processingStatus: 'received' } as KycEvent;
    eventsRepo.findOne.mockResolvedValue(event);
    eventsRepo.save.mockResolvedValue(event);
    kycService.updateInvestorStatus.mockRejectedValue(new Error('DB error'));

    await expect(processor.process(makeJob('evt-3'))).rejects.toThrow('DB error');
    expect(eventsRepo.save).toHaveBeenCalledWith(expect.objectContaining({ processingStatus: 'failed' }));
  });
});

