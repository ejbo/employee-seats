"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

const AssistantPanel = dynamic(() => import("./assistant-panel").then((m) => m.AssistantPanel), { ssr: false });

/** 顶栏的「AI 助手」入口；面板首次打开时才加载。 */
export function AssistantLauncher() {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="h-9 gap-1.5 px-2.5"
        data-tour="assistant"
        aria-label="AI 助手"
        aria-expanded={open}
        onClick={() => {
          setLoaded(true);
          setOpen(true);
        }}
      >
        <Sparkles className="h-4 w-4" />
        <span className="hidden md:inline">AI 助手</span>
      </Button>
      {loaded && <AssistantPanel open={open} onOpenChange={setOpen} />}
    </>
  );
}
