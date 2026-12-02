import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({ cors: { origin: '*' } })
export class MessagingGateway {
  @WebSocketServer()
  server!: Server;

  @SubscribeMessage('message.send')
  send(@ConnectedSocket() client: Socket, @MessageBody() payload: { conversationId: string; text: string }) {
    client.to(payload.conversationId).emit('message.received', {
      id: `msg-${Date.now()}`,
      ...payload,
      sentAt: new Date().toISOString(),
    });
  }

  @SubscribeMessage('conversation.join')
  join(@ConnectedSocket() client: Socket, @MessageBody() payload: { conversationId: string }) {
    void client.join(payload.conversationId);
  }
}
