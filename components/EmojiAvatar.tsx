import { getDefaultEmoji, getEmojiUrl } from "@/lib/emoji";

interface Props {
  emoji: string;
  userId: string;
  size?: number;
  className?: string;
}

export default function EmojiAvatar({ emoji, userId, size = 36, className }: Props) {
  const url = getEmojiUrl(emoji || getDefaultEmoji(userId)) ?? '/profile/animal_001.png';

  return (
    <img
      src={url}
      alt="avatar"
      width={size}
      height={size}
      style={{ borderRadius: "50%", objectFit: "cover" }}
      className={className}
    />
  );
}
