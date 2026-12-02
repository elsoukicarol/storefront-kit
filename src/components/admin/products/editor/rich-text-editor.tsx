"use client";

import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  BoldIcon,
  Heading2Icon,
  Heading3Icon,
  ItalicIcon,
  LinkIcon,
  ListIcon,
  ListOrderedIcon,
  QuoteIcon,
  Redo2Icon,
  Undo2Icon,
} from "lucide-react";

import { cn } from "cn";

/** Rich text for product descriptions. Output HTML is sanitized again on the server. */
export function RichTextEditor({
  value,
  onChange,
  labelledBy,
  placeholder,
}: {
  value: string;
  onChange: (html: string) => void;
  labelledBy: string;
  placeholder?: string;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        codeBlock: false,
        link: { openOnClick: false, autolink: true, protocols: ["http", "https", "mailto"] },
      }),
      Placeholder.configure({ placeholder: placeholder ?? "Describe the product…" }),
    ],
    content: value,
    editorProps: {
      attributes: {
        class: "prose prose-sm max-w-none min-h-40 px-3 py-2 focus:outline-none dark:prose-invert",
        "aria-labelledby": labelledBy,
        role: "textbox",
        "aria-multiline": "true",
      },
    },
    onUpdate: ({ editor }) => onChange(editor.isEmpty ? "" : editor.getHTML()),
  });

  const state = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor
        ? {
            bold: editor.isActive("bold"),
            italic: editor.isActive("italic"),
            h2: editor.isActive("heading", { level: 2 }),
            h3: editor.isActive("heading", { level: 3 }),
            bullet: editor.isActive("bulletList"),
            ordered: editor.isActive("orderedList"),
            quote: editor.isActive("blockquote"),
            link: editor.isActive("link"),
            undo: editor.can().undo(),
            redo: editor.can().redo(),
          }
        : null,
  });

  const button = (
    label: string,
    icon: React.ReactNode,
    active: boolean | undefined,
    run: () => void,
    disabled = false,
  ) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={!editor || disabled}
      onClick={run}
      className={cn(
        "rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40 [&_svg]:size-4",
        active && "bg-muted text-foreground",
      )}
    >
      {icon}
    </button>
  );

  const chain = () => editor!.chain().focus();

  return (
    <div className="rounded-md border border-input focus-within:ring-2 focus-within:ring-ring/50">
      <div className="flex flex-wrap gap-0.5 border-b p-1" role="toolbar" aria-label="Formatting">
        {button("Bold", <BoldIcon />, state?.bold, () => chain().toggleBold().run())}
        {button("Italic", <ItalicIcon />, state?.italic, () => chain().toggleItalic().run())}
        {button("Heading", <Heading2Icon />, state?.h2, () =>
          chain().toggleHeading({ level: 2 }).run(),
        )}
        {button("Subheading", <Heading3Icon />, state?.h3, () =>
          chain().toggleHeading({ level: 3 }).run(),
        )}
        {button("Bulleted list", <ListIcon />, state?.bullet, () =>
          chain().toggleBulletList().run(),
        )}
        {button("Numbered list", <ListOrderedIcon />, state?.ordered, () =>
          chain().toggleOrderedList().run(),
        )}
        {button("Quote", <QuoteIcon />, state?.quote, () => chain().toggleBlockquote().run())}
        {button("Link", <LinkIcon />, state?.link, () => {
          if (editor!.isActive("link")) {
            chain().unsetLink().run();
            return;
          }
          const url = window.prompt("Link to (https://…)");
          if (url && /^(https?:\/\/|mailto:|\/)/i.test(url.trim()))
            chain().setLink({ href: url.trim() }).run();
        })}
        <span className="mx-1 w-px bg-border" aria-hidden />
        {button("Undo", <Undo2Icon />, false, () => chain().undo().run(), !state?.undo)}
        {button("Redo", <Redo2Icon />, false, () => chain().redo().run(), !state?.redo)}
      </div>
      <EditorContent editor={editor} />
    </div>
  );
}
