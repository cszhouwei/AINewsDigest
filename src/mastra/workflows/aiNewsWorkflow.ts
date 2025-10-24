import { createStep, createWorkflow } from "../inngest";
import { z } from "zod";
import { RuntimeContext } from "@mastra/core/di";
import { aiNewsAgent } from "../agents/aiNewsAgent";
import { fetchAiNewsTool } from "../tools/fetchAiNews";
import { generateAiImageTool } from "../tools/generateAiImage";
import { sendTelegramMessageTool } from "../tools/sendTelegramMessage";
import { generateText } from "ai";
import { createOpenAI } from "@ai-sdk/openai";

const runtimeContext = new RuntimeContext();

// Create OpenAI instance for direct API calls
const openai = createOpenAI({
  baseURL: process.env.OPENAI_BASE_URL || undefined,
  apiKey: process.env.OPENAI_API_KEY,
});

/**
 * Step 1: Fetch AI News
 * Aggregates AI news from multiple sources
 */
const fetchNewsStep = createStep({
  id: "fetch-ai-news",
  description: "Fetches the latest AI news from multiple sources",
  
  inputSchema: z.object({
    trigger: z.string().optional().default("cron"),
  }),
  
  outputSchema: z.object({
    articles: z.array(z.object({
      title: z.string(),
      url: z.string(),
      score: z.number().optional(),
      source: z.string(),
      timestamp: z.number().optional(),
    })),
    totalCount: z.number(),
  }),
  
  execute: async ({ mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('📰 [FetchNewsStep] Fetching AI news from multiple sources...');
    
    const result = await fetchAiNewsTool.execute({
      context: { limit: 10 },
      runtimeContext,
    });
    
    logger?.info('✅ [FetchNewsStep] Fetched AI news', { 
      totalArticles: result.totalCount 
    });
    
    return result;
  },
});

/**
 * Step 2: Summarize Top News
 * Uses AI agent to summarize the top 5 news articles
 */
const summarizeNewsStep = createStep({
  id: "summarize-top-news",
  description: "Summarizes the top 5 AI news articles using LLM",
  
  inputSchema: z.object({
    articles: z.array(z.object({
      title: z.string(),
      url: z.string(),
      score: z.number().optional(),
      source: z.string(),
      timestamp: z.number().optional(),
    })),
    totalCount: z.number(),
  }),
  
  outputSchema: z.object({
    summary: z.string(),
    topArticles: z.array(z.object({
      title: z.string(),
      url: z.string(),
      source: z.string(),
    })),
  }),
  
  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🤖 [SummarizeNewsStep] Starting to summarize top AI news...');
    
    // Get top 5 articles
    const topArticles = inputData.articles.slice(0, 5);
    
    // Build prompt for agent
    const articlesText = topArticles.map((article, index) => 
      `${index + 1}. **${article.title}**\n   Source: ${article.source}\n   URL: ${article.url}\n   Score: ${article.score || 'N/A'}`
    ).join('\n\n');
    
    const prompt = `Here are the top 5 AI news articles for today:

${articlesText}

Please provide a concise summary of these top 5 AI news stories. For each story:
1. Explain what it's about in 1-2 sentences
2. Why it's significant or interesting

Format the summary in a way that's easy to read in a Telegram message. Use Markdown formatting. Keep it engaging and informative.`;
    
    logger?.info('📝 [SummarizeNewsStep] Calling OpenAI to generate summary...');
    
    // Use AI SDK directly to avoid streaming compatibility issues
    const { text } = await generateText({
      model: openai('gpt-4o'),
      messages: [
        {
          role: 'system',
          content: 'You are an AI News Assistant, an expert in artificial intelligence, machine learning, and technology news. Provide concise, engaging summaries of AI news articles.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
    });
    
    logger?.info('✅ [SummarizeNewsStep] Summary generated', { 
      summaryLength: text.length 
    });
    
    return {
      summary: text,
      topArticles: topArticles.map(a => ({
        title: a.title,
        url: a.url,
        source: a.source,
      })),
    };
  },
});

/**
 * Step 3: Generate Image
 * Creates an AI-generated image relevant to the news
 */
const generateImageStep = createStep({
  id: "generate-news-image",
  description: "Generates an AI image related to the news",
  
  inputSchema: z.object({
    summary: z.string(),
    topArticles: z.array(z.object({
      title: z.string(),
      url: z.string(),
      source: z.string(),
    })),
  }),
  
  outputSchema: z.object({
    imageUrl: z.string(),
    summary: z.string(),
    topArticles: z.array(z.object({
      title: z.string(),
      url: z.string(),
      source: z.string(),
    })),
  }),
  
  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🎨 [GenerateImageStep] Generating AI image for news...');
    
    // Create a prompt for DALL-E based on the news topics
    const topicsText = inputData.topArticles.slice(0, 3).map(a => a.title).join(', ');
    
    const imagePrompt = `A modern, professional illustration representing today's AI news. The image should convey themes of artificial intelligence, technology innovation, and digital transformation. Style: clean, futuristic, digital art. Relevant topics: ${topicsText}`;
    
    logger?.info('📝 [GenerateImageStep] Image prompt created', { 
      promptLength: imagePrompt.length 
    });
    
    const result = await generateAiImageTool.execute({
      context: { 
        prompt: imagePrompt,
        size: "1024x1024",
      },
      runtimeContext,
    });
    
    logger?.info('✅ [GenerateImageStep] Image generated successfully');
    
    return {
      imageUrl: result.imageUrl,
      summary: inputData.summary,
      topArticles: inputData.topArticles,
    };
  },
});

/**
 * Step 4: Send to Telegram
 * Sends the formatted news summary with image to Telegram
 */
const sendToTelegramStep = createStep({
  id: "send-to-telegram",
  description: "Sends the AI news summary with image to Telegram",
  
  inputSchema: z.object({
    imageUrl: z.string(),
    summary: z.string(),
    topArticles: z.array(z.object({
      title: z.string(),
      url: z.string(),
      source: z.string(),
    })),
  }),
  
  outputSchema: z.object({
    success: z.boolean(),
    messageId: z.number().optional(),
    error: z.string().optional(),
  }),
  
  execute: async ({ inputData, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('📱 [SendToTelegramStep] Sending news to Telegram...');
    
    // Format the message with header
    const date = new Date().toLocaleDateString('en-US', { 
      weekday: 'long', 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric' 
    });
    
    const message = `🤖 *AI News Daily Brief*\n📅 ${date}\n\n${inputData.summary}\n\n---\n💬 Reply to this message to chat about any of these stories!`;
    
    logger?.info('📝 [SendToTelegramStep] Message formatted', { 
      messageLength: message.length 
    });
    
    const result = await sendTelegramMessageTool.execute({
      context: {
        text: message,
        imageUrl: inputData.imageUrl,
      },
      runtimeContext,
    });
    
    if (result.success) {
      logger?.info('✅ [SendToTelegramStep] Successfully sent to Telegram', { 
        messageId: result.messageId 
      });
    } else {
      logger?.error('❌ [SendToTelegramStep] Failed to send to Telegram', { 
        error: result.error 
      });
    }
    
    return result;
  },
});

/**
 * AI News Workflow
 * Orchestrates the complete flow: fetch → summarize → generate image → send
 */
export const aiNewsWorkflow = createWorkflow({
  id: "ai-news-workflow",
  description: "Daily AI news aggregation, summarization, and delivery to Telegram",
  
  inputSchema: z.object({
    trigger: z.string().optional().default("cron"),
  }),
  
  outputSchema: z.object({
    success: z.boolean(),
    messageId: z.number().optional(),
    error: z.string().optional(),
  }),
})
  .then(fetchNewsStep)
  .then(summarizeNewsStep)
  .then(generateImageStep)
  .then(sendToTelegramStep)
  .commit();
