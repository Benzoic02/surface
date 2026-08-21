export type Sender = 'incoming' | 'outgoing';
export type MessageStatus = 'sent' | 'read';

export interface Message {
  id: string;
  text: string;
  sender: Sender;
  timestamp: string;
  status?: MessageStatus;
}
