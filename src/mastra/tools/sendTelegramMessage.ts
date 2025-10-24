import { createTool } from "@mastra/core/tools";
import { z } from "zod";

/**
 * Send Telegram Message Tool
 * Sends formatted messages with optional images to Telegram
 */
export const sendTelegramMessageTool = createTool({
  id: "send-telegram-message",
  description: "Sends a formatted message with optional image to Telegram",
  
  inputSchema: z.object({
    text: z.string().describe("The message text to send (supports Markdown)"),
    imageUrl: z.string().optional().describe("Optional image URL to include with the message"),
    chatId: z.string().optional().describe("Telegram chat ID (defaults to env var)"),
  }),
  
  outputSchema: z.object({
    success: z.boolean(),
    messageId: z.number().optional(),
    error: z.string().optional(),
  }),
  
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('📱 [SendTelegramMessage] Starting to send message to Telegram', { 
      hasImage: !!context.imageUrl,
      textLength: context.text.length 
    });
    
    try {
      const botToken = process.env.TELEGRAM_BOT_TOKEN;
      const chatId = context.chatId || process.env.TELEGRAM_CHAT_ID;
      
      if (!botToken) {
        throw new Error('TELEGRAM_BOT_TOKEN environment variable is not set');
      }
      
      if (!chatId) {
        throw new Error('TELEGRAM_CHAT_ID is not provided and environment variable is not set');
      }
      
      logger?.info('📝 [SendTelegramMessage] Sending to Telegram API...', { chatId });
      
      let response;
      
      if (context.imageUrl) {
        // Send photo with caption
        const formData = new URLSearchParams();
        formData.append('chat_id', chatId);
        formData.append('photo', context.imageUrl);
        formData.append('caption', context.text);
        formData.append('parse_mode', 'Markdown');
        
        response = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: formData.toString(),
        });
      } else {
        // Send text message only
        const formData = new URLSearchParams();
        formData.append('chat_id', chatId);
        formData.append('text', context.text);
        formData.append('parse_mode', 'Markdown');
        
        response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: formData.toString(),
        });
      }
      
      const data = await response.json();
      
      if (!response.ok || !data.ok) {
        logger?.error('❌ [SendTelegramMessage] Telegram API error', { 
          status: response.status,
          error: data.description 
        });
        
        return {
          success: false,
          error: data.description || 'Unknown error from Telegram API',
        };
      }
      
      logger?.info('✅ [SendTelegramMessage] Successfully sent message to Telegram', { 
        messageId: data.result.message_id,
        hasImage: !!context.imageUrl
      });
      
      return {
        success: true,
        messageId: data.result.message_id,
      };
      
    } catch (error) {
      logger?.error('❌ [SendTelegramMessage] Error sending message', { error });
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  },
});
