import { registerTelegramTrigger, TriggerInfoTelegramOnNewMessage } from "./telegramTriggers";
import { Mastra } from "@mastra/core";

/**
 * Telegram Bot Handler for AI News
 * Handles incoming messages and enables interactive chat about AI news
 */
async function handleTelegramMessage(
  mastra: Mastra,
  triggerInfo: TriggerInfoTelegramOnNewMessage
) {
  const logger = mastra.getLogger();
  
  logger?.info('💬 [TelegramBot] Received message', {
    userName: triggerInfo.params.userName,
    message: triggerInfo.params.message,
  });
  
  try {
    const { message: userMessage, userName } = triggerInfo.params;
    const chatId = triggerInfo.payload.message.chat.id;
    
    // Get the AI news agent
    const agent = mastra.getAgent('aiNewsAgent');
    
    if (!agent) {
      logger?.error('❌ [TelegramBot] AI News Agent not found');
      return;
    }
    
    logger?.info('🤖 [TelegramBot] Calling AI agent with user message...');
    
    // Generate response using the agent with memory
    // This maintains conversation context across messages
    const { text } = await agent.generate(
      [{ role: "user", content: userMessage }],
      {
        resourceId: "telegram-bot",
        threadId: `user-${userName || chatId}`,
        maxSteps: 5,
      }
    );
    
    logger?.info('✅ [TelegramBot] Agent response generated', { 
      responseLength: text.length 
    });
    
    // Send response back to Telegram
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    
    if (!botToken) {
      logger?.error('❌ [TelegramBot] TELEGRAM_BOT_TOKEN not set');
      return;
    }
    
    const formData = new URLSearchParams();
    formData.append('chat_id', chatId.toString());
    formData.append('text', text);
    formData.append('parse_mode', 'Markdown');
    
    const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: formData.toString(),
    });
    
    const data = await response.json();
    
    if (data.ok) {
      logger?.info('✅ [TelegramBot] Response sent successfully', { 
        messageId: data.result.message_id 
      });
    } else {
      logger?.error('❌ [TelegramBot] Failed to send response', { 
        error: data.description 
      });
    }
    
  } catch (error) {
    logger?.error('❌ [TelegramBot] Error processing message', { error });
  }
}

// Register the Telegram trigger
export const aiNewsTelegramTriggers = registerTelegramTrigger({
  triggerType: "telegram/message",
  handler: handleTelegramMessage,
});
