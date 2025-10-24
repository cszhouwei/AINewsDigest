import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import OpenAI from "openai";

/**
 * Generate AI Image Tool
 * Uses DALL-E to generate images based on text prompts
 */
export const generateAiImageTool = createTool({
  id: "generate-ai-image",
  description: "Generates an AI image using DALL-E based on a text prompt",
  
  inputSchema: z.object({
    prompt: z.string().describe("The text prompt describing the image to generate"),
    size: z.enum(["1024x1024", "1792x1024", "1024x1792"]).optional().default("1024x1024").describe("Image size"),
  }),
  
  outputSchema: z.object({
    imageUrl: z.string(),
    prompt: z.string(),
  }),
  
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🎨 [GenerateAiImage] Starting image generation', { prompt: context.prompt });
    
    try {
      const openai = new OpenAI({
        apiKey: process.env.OPENAI_API_KEY,
      });
      
      logger?.info('📝 [GenerateAiImage] Calling DALL-E API...');
      
      const response = await openai.images.generate({
        model: "dall-e-3",
        prompt: context.prompt,
        n: 1,
        size: context.size || "1024x1024",
        quality: "standard",
      });
      
      if (!response.data || response.data.length === 0) {
        throw new Error('No image data returned from DALL-E');
      }
      
      const imageUrl = response.data[0]?.url;
      
      if (!imageUrl) {
        throw new Error('No image URL returned from DALL-E');
      }
      
      logger?.info('✅ [GenerateAiImage] Successfully generated image', { 
        imageUrl: imageUrl.substring(0, 50) + '...',
        prompt: context.prompt
      });
      
      return {
        imageUrl,
        prompt: context.prompt,
      };
      
    } catch (error) {
      logger?.error('❌ [GenerateAiImage] Error generating image', { error });
      throw error;
    }
  },
});
