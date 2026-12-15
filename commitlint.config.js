export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    // Conventional types plus `release`, which promotes a release candidate
    // (see "Release candidates" in the README).
    "type-enum": [
      2,
      "always",
      [
        "build",
        "chore",
        "ci",
        "docs",
        "feat",
        "fix",
        "perf",
        "refactor",
        "release",
        "revert",
        "style",
        "test",
      ],
    ],
    "scope-enum": [
      2,
      "always",
      [
        "bot",
        "commands",
        "accounts",
        "pentas",
        "games",
        "riot",
        "db",
        "redis",
        "web",
        "config",
        "deps",
      ],
    ],
  },
};
