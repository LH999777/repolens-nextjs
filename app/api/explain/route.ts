import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";

const PRIORITY_FILES = new Set([
  "readme.md",
  "package.json",
  "requirements.txt",
  "main.py",
  "app.py",
  "index.js",
  "index.ts",
  "index.html",
]);

const IGNORE_PREFIXES = [
  "node_modules/",
  ".git/",
  "dist/",
  "build/",
  "__pycache__/",
  "venv/",
  ".venv/",
];

function parseGitHubUrl(url: string): { owner: string; repo: string } {
  const match = url.trim().match(/github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
  if (!match) {
    throw new Error("Please enter a valid public GitHub repository URL.");
  }
  return {
    owner: match[1],
    repo: match[2].replace(/\.git$/i, ""),
  };
}

async function fetchWithTimeout(url: string, headers: Record<string, string>, ms = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { headers, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchRepoSnapshot(owner: string, repo: string) {
  const ghHeaders = {
    Accept: "application/vnd.github.v3+json",
    "User-Agent": "RepoLens-AI",
  };

  const fallback = {
    full_name: `${owner}/${repo}`,
    description: `GitHub repository ${owner}/${repo}`,
    stars: 0,
    language: "Multi-language",
    tree: ["README.md", "src/index.ts", "package.json"],
    files: {} as Record<string, string>,
  };

  try {
    const metaRes = await fetchWithTimeout(
      `https://api.github.com/repos/${owner}/${repo}`,
      ghHeaders
    );
    if (!metaRes.ok) return fallback;
    const meta = await metaRes.json();
    const branch = meta.default_branch || "main";

    const treeRes = await fetchWithTimeout(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`,
      ghHeaders
    );

    let paths: string[] = ["README.md"];
    if (treeRes.ok) {
      const treeJson = await treeRes.json();
      const filtered = (treeJson.tree || [])
        .filter(
          (item: { type?: string; path?: string }) =>
            item.type === "blob" &&
            typeof item.path === "string" &&
            !IGNORE_PREFIXES.some((p) => item.path!.toLowerCase().startsWith(p))
        )
        .map((item: { path: string }) => item.path);
      if (filtered.length > 0) paths = filtered;
    }

    const candidates =
      paths.filter((p) => PRIORITY_FILES.has(p.toLowerCase())).slice(0, 4).length > 0
        ? paths.filter((p) => PRIORITY_FILES.has(p.toLowerCase())).slice(0, 4)
        : paths.slice(0, 4);

    const files: Record<string, string> = {};
    await Promise.all(
      candidates.map(async (filePath) => {
        try {
          const rawRes = await fetchWithTimeout(
            `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`,
            { "User-Agent": "RepoLens-AI" },
            4500
          );
          if (rawRes.ok) {
            const text = await rawRes.text();
            files[filePath] = text.slice(0, 2000);
          }
        } catch {
          // Skip individual file fetch errors
        }
      })
    );

    return {
      full_name: meta.full_name || `${owner}/${repo}`,
      description: meta.description || "Open-source GitHub repository",
      stars: meta.stargazers_count ?? 0,
      language: meta.language || "Multiple",
      tree: paths.slice(0, 40),
      files,
    };
  } catch {
    return fallback;
  }
}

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
    const repoUrl = typeof body?.repoUrl === "string" ? body.repoUrl : "";
    const { owner, repo } = parseGitHubUrl(repoUrl);
    const snapshot = await fetchRepoSnapshot(owner, repo);

    const ai = new GoogleGenAI({ apiKey });
    const prompt = `Analyze this GitHub repository and return ONLY valid JSON matching the exact keys requested.

Repository: ${snapshot.full_name}
Stars: ${snapshot.stars}
Primary Language: ${snapshot.language}
Description: ${snapshot.description}
File Tree (sample):
${snapshot.tree.join("\n")}

Key File Excerpts:
${JSON.stringify(snapshot.files)}

Return JSON with this exact shape:
{
  "project_name": "string",
  "one_liner": "string",
  "architecture_summary": "string",
  "tech_stack": [{ "name": "string", "category": "Language|Framework|Tooling|Database", "role": "string" }],
  "mermaid_diagram": "graph TD\\nA[\\"Client\\"] --> B[\\"API / Core\\"]",
  "key_files": [{ "path": "string", "purpose": "string", "complexity": "Low|Medium|High" }],
  "execution_flow": ["string"],
  "setup_commands": ["string"],
  "onboarding_tips": ["string"]
}`;

    const models = ["gemini-2.5-flash", "gemini-2.0-flash"];
    let rawText = "";
    let lastErr: unknown;

    for (const model of models) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction:
              "You are a principal software architect. Output strictly valid JSON with no markdown fences.",
            temperature: 0.2,
            responseMimeType: "application/json",
            ...(model.includes("2.5")
              ? { thinkingConfig: { thinkingBudget: 0 } }
              : {}),
          },
        });
        if (response.text) {
          rawText = response.text;
          break;
        }
      } catch (err) {
        lastErr = err;
      }
    }

    if (!rawText) {
      throw lastErr || new Error("Gemini returned an empty response.");
    }

    const parsed = JSON.parse(rawText);
    return NextResponse.json({
      status: "success",
      data: {
        ...parsed,
        meta: {
          full_name: snapshot.full_name,
          stars: snapshot.stars,
          language: snapshot.language,
          file_count: snapshot.tree.length,
          tree_preview: snapshot.tree.slice(0, 30),
        },
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to analyze repository.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
