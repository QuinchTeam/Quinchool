import { ChatListSidebar } from "@/features/chatbot/components/chat-list-sidebar";

export default function ChatLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0">
      {children}
      <ChatListSidebar />
    </div>
  );
}
