// Prototype defaults. Change these values to compare future generations.
export const learningAgentConfig = {
  promptVersion: "unresolved-question-v4",
  temperature: 0.3,
  chunkBytes: 3500,
  maxQuestions: 2,
  candidatesPerChunk: 2,
  maxReviewCandidates: 3,
  maxRelatedPassages: 6,
  contextTokens: 8192,
  maxOutputTokens: 768,
  thinking: false,
  historyMessages: 12,
  styleRewriteAttempts: 1,
};
