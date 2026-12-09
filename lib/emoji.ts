export const ANIMAL_EMOJIS = Array.from({ length: 25 }, (_, i) =>
  String(i + 1).padStart(3, '0')
);

export const getEmojiUrl = (emoji: string) => {
  if (/^\d{3}$/.test(emoji)) {
    return `/profile/animal_${emoji}.png`;
  }
  return null;
};

export const getDefaultEmoji = (userId: string) => {
  const idx = userId.charCodeAt(0) % ANIMAL_EMOJIS.length;
  return ANIMAL_EMOJIS[idx];
};
