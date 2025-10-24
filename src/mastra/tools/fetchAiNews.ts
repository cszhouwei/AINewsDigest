import { createTool } from "@mastra/core/tools";
import { z } from "zod";

/**
 * Fetch AI News Tool
 * Aggregates AI-related news from multiple sources
 */
export const fetchAiNewsTool = createTool({
  id: "fetch-ai-news",
  description: "Fetches the latest AI news from multiple sources like Hacker News and Reddit",
  
  inputSchema: z.object({
    limit: z.number().optional().default(10).describe("Number of articles to fetch per source"),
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
  
  execute: async ({ context, mastra }) => {
    const logger = mastra?.getLogger();
    logger?.info('🔧 [FetchAiNews] Starting to fetch AI news', { limit: context.limit });
    
    const articles: Array<{
      title: string;
      url: string;
      score?: number;
      source: string;
      timestamp?: number;
    }> = [];
    
    try {
      // Fetch from Hacker News
      logger?.info('📰 [FetchAiNews] Fetching from Hacker News...');
      const hnResponse = await fetch('https://hacker-news.firebaseio.com/v0/topstories.json');
      const topStoryIds = await hnResponse.json();
      
      // Fetch details for top stories
      const storyPromises = topStoryIds.slice(0, context.limit || 10).map(async (id: number) => {
        const storyResponse = await fetch(`https://hacker-news.firebaseio.com/v0/item/${id}.json`);
        return storyResponse.json();
      });
      
      const stories = await Promise.all(storyPromises);
      
      // Filter for AI-related content
      const aiKeywords = ['ai', 'artificial intelligence', 'machine learning', 'ml', 'gpt', 'llm', 'neural', 'openai', 'anthropic', 'deepmind', 'gemini', 'claude', 'chatgpt', 'deep learning', 'generative'];
      
      for (const story of stories) {
        if (!story || !story.title) continue;
        
        const titleLower = story.title.toLowerCase();
        const isAiRelated = aiKeywords.some(keyword => titleLower.includes(keyword));
        
        if (isAiRelated && story.url) {
          articles.push({
            title: story.title,
            url: story.url,
            score: story.score || 0,
            source: 'Hacker News',
            timestamp: story.time,
          });
        }
      }
      
      logger?.info('✅ [FetchAiNews] Fetched articles from Hacker News', { count: articles.length });
      
      // Fetch from Reddit r/artificial
      logger?.info('📰 [FetchAiNews] Fetching from Reddit r/artificial...');
      try {
        const redditResponse = await fetch('https://www.reddit.com/r/artificial/hot.json?limit=20', {
          headers: {
            'User-Agent': 'MastraAINewsBot/1.0'
          }
        });
        
        if (redditResponse.ok) {
          const redditData = await redditResponse.json();
          
          if (redditData.data && redditData.data.children) {
            for (const post of redditData.data.children) {
              const postData = post.data;
              
              // Skip self posts without URLs
              if (!postData.url || postData.is_self) continue;
              
              articles.push({
                title: postData.title,
                url: postData.url,
                score: postData.score || 0,
                source: 'Reddit r/artificial',
                timestamp: postData.created_utc,
              });
            }
          }
          
          logger?.info('✅ [FetchAiNews] Fetched articles from Reddit', { totalCount: articles.length });
        } else {
          logger?.warn('⚠️ [FetchAiNews] Reddit API returned non-OK status', { status: redditResponse.status });
        }
      } catch (redditError) {
        logger?.warn('⚠️ [FetchAiNews] Failed to fetch from Reddit, continuing with other sources', { error: redditError });
      }
      
      // Sort by score (popularity)
      articles.sort((a, b) => (b.score || 0) - (a.score || 0));
      
      logger?.info('✅ [FetchAiNews] Successfully fetched and sorted AI news', { 
        totalArticles: articles.length,
        sources: ['Hacker News', 'Reddit']
      });
      
      return {
        articles,
        totalCount: articles.length,
      };
      
    } catch (error) {
      logger?.error('❌ [FetchAiNews] Error fetching AI news', { error });
      throw error;
    }
  },
});
