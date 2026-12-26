// `node --test tests/*.test.js` - the BildeQuiz video tools (Dec 2026): tools/shrink_bildequiz_videos.py
// (makes the videos small enough for phones/iPad) and tools/replace_s3_videos.py (puts them on S3 under
// the same names, and the rollback). The cases are Python (tests/support/video_tools_cases.py): a fake S3
// on localhost, made-up MP4 box files and one real ffmpeg run. Nothing here touches the real S3 or EC2.
// TOOLS_ROOT=<dir with tools/> runs them on other copies of the tools (fail-on-old check).
const test = require("node:test");
const assert = require("node:assert");
const path = require("path");
const { spawnSync } = require("child_process");

const run = spawnSync("python3", ["-I", path.join(__dirname, "support", "video_tools_cases.py")], {
  encoding: "utf8",
  env: { ...process.env },
  timeout: 300000,
});
const rows = (run.stdout || "").split("\n").filter(Boolean).map((line) => JSON.parse(line));

test("the Python cases ran (all 15 of them)", () => {
  assert.strictEqual(run.status, 0, run.stderr);
  assert.strictEqual(rows.length, 15, run.stderr);
});

for (const row of rows) {
  test(`video tools: ${row.name}${row.skipped ? ` (skipped: ${row.skipped})` : ""}`, () => {
    assert.ok(row.ok, row.msg);
  });
}
