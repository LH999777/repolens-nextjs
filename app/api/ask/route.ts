import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is missing in Vercel Environment Variables." },
        { status: 500 }
      );
    }

    const body = await req.json();
    const repoContext = typeof body?.repoContext === "string" ? body.repoContext : "";
    const question = typeof body?.question === "string" ? body.question.trim() : "";

    if (!question) {
      return NextResponse.json({ error: "Question is required." }, { status: 400 });
    }

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `Repository Architecture Context:\n${repoContext.slice(0, 12000)}\n\nQuestion: ${question}`,
      config: {
        systemInstruction:
          "Answer concisely with concrete file paths, architecture reasoning, and clear bullet points.",
        temperature: 0.25,
        thinkingConfig: { thinkingBudget: 0 },
      },
    });

    return NextResponse.json({
      status: "success",
      answer: response.text || "No response generated.",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to answer question.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
