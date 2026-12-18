import amqp from 'amqplib';

type AmqpConnection = Awaited<ReturnType<typeof amqp.connect>>;
type AmqpChannel = Awaited<ReturnType<AmqpConnection['createChannel']>>;

let channel: AmqpChannel | null = null;
let connection: AmqpConnection | null = null;
const queueName = 'user_events';

async function connectQueue(): Promise<void> {
  try {
    connection = await amqp.connect(process.env.RABBITMQ_URL || 'amqp://localhost');
    channel = await connection.createChannel();
    await channel.assertQueue(queueName);
  } catch (error) {
    console.error('RabbitMQ connection failed', error);
  }
}

async function publishMessage(queue: string, message: unknown): Promise<void> {
  try {
    if (!channel) {
      await connectQueue();
    }

    if (!channel) {
      console.error('RabbitMQ channel is not available');
      return;
    }

    await channel.assertQueue(queue, { durable: true });
    channel.sendToQueue(queue, Buffer.from(JSON.stringify(message)), { persistent: true });
  } catch (error) {
    console.log(error);
  }
}

export { connectQueue, publishMessage, queueName };
