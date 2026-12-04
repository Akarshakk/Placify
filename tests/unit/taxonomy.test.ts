import { describe, expect, it } from "vitest";
import { normalizeSkill } from "@/lib/engines/taxonomy";

describe("normalizeSkill", () => {
  it.each([
    ["Next.js 16", "nextjs"], ["Gemini 2.0", "llm-apis"], ["Gemini 2.0 Flash", "llm-apis"], ["Python 3.11", "python"], ["python3", "python"],
    ["Node.js v20", "nodejs"], ["React 19", "react"], ["Java 17+", "java"], ["HTML5", "html"], ["C++", "cpp"], ["ES6", "javascript"],
    ["LangGraph.js", "llm-orchestration"], ["LangChain", "llm-orchestration"], ["LlamaIndex", "llm-orchestration"], ["RAG", "rag"],
    ["Pinecone", "vector-databases"], ["FAISS", "vector-databases"], ["Qdrant", "vector-databases"], ["XGBoost", "xgboost"],
    ["OpenAI API", "llm-apis"], ["Google Gemini", "llm-apis"], ["Anthropic API", "llm-apis"], ["Prisma", "prisma"], ["Neo4j", "neo4j"],
    ["GSAP", "gsap"], ["next-auth", "nextauth"], ["Python Programming", "python"], ["Dynamic Programming", "dynamic-programming"],
  ])("%s → %s", (text, slug) => expect(normalizeSkill(text)).toBe(slug));

  it("unknown stays null", () => expect(normalizeSkill("Underwater basket weaving 2")).toBeNull());
});
