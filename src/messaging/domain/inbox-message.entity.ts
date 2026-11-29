import { Entity, Property } from '@mikro-orm/decorators/legacy';

@Entity({ tableName: 'inbox_messages' })
export class InboxMessage {
  @Property({ length: 255, primary: true })
  messageId: string;

  @Property({ length: 100, primary: true })
  consumerName: string;

  @Property({ length: 64 })
  payloadHash: string;

  @Property()
  receivedAt: Date = new Date();

  @Property({ nullable: true })
  processedAt?: Date;

  private constructor() {
    this.messageId = '';
    this.consumerName = '';
    this.payloadHash = '';
  }

  static receive(props: {
    messageId: string;
    consumerName: string;
    payloadHash: string;
  }): InboxMessage {
    const msg = new InboxMessage();
    msg.messageId = props.messageId;
    msg.consumerName = props.consumerName;
    msg.payloadHash = props.payloadHash;
    msg.receivedAt = new Date();
    return msg;
  }

  static rehydrate(state: Partial<InboxMessage>): InboxMessage {
    const msg = new InboxMessage();
    Object.assign(msg, state);
    return msg;
  }

  isProcessed(): boolean {
    return this.processedAt !== undefined && this.processedAt !== null;
  }

  markProcessed(at: Date): void {
    this.processedAt = at;
  }
}
