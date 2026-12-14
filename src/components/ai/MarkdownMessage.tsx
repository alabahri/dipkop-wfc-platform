"use client";

import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { Check, Copy } from "lucide-react";

function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const lang = className?.replace("language-", "") || "code";
  const text = String(children ?? "").replace(/\n$/, "");

  const handleCopy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-[#2C3530] bg-[#141916] text-[#ECFDF5] not-prose">
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#1D2521] border-b border-[#2C3530] text-[11px] font-mono text-[#9AB3A4]">
        <span>{lang}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 hover:text-white transition"
        >
          {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-xs leading-relaxed font-mono">
        <code>{text}</code>
      </pre>
    </div>
  );
}

export function MarkdownMessage({
  content,
  darkMode = false,
}: {
  content: string;
  darkMode?: boolean;
}) {
  return (
    <div
      className={`prose prose-sm max-w-none break-words ${
        darkMode ? "prose-invert" : "prose-stone"
      } prose-pre:p-0 prose-pre:bg-transparent prose-table:border-collapse`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          code({ className, children, ...props }) {
            const isBlock =
              Boolean(className) || String(children ?? "").includes("\n");
            if (!isBlock) {
              return (
                <code
                  className={`px-1.5 py-0.5 rounded text-xs font-mono ${
                    darkMode
                      ? "bg-[#26322B] text-[#A7F3D0]"
                      : "bg-[#EFECE2] text-[#1B3A2D]"
                  }`}
                  {...props}
                >
                  {children}
                </code>
              );
            }
            return <CodeBlock className={className}>{children}</CodeBlock>;
          },
          table({ children }) {
            return (
              <div className="overflow-x-auto my-3">
                <table className="min-w-full text-xs border border-[#D8D5CB] dark:border-[#323B35]">
                  {children}
                </table>
              </div>
            );
          },
          th({ children }) {
            return (
              <th className="px-3 py-2 text-left font-bold bg-[#F3F1E8] dark:bg-[#222B26] border border-[#D8D5CB] dark:border-[#323B35]">
                {children}
              </th>
            );
          },
          td({ children }) {
            return (
              <td className="px-3 py-2 border border-[#D8D5CB] dark:border-[#323B35]">
                {children}
              </td>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
