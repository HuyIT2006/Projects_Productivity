import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Hàm tính điểm năng suất thành viên theo công thức chuẩn của Luồng 8
 */
function calculateProductivityScore({
  tasksCompleted,
  avgCompleted,
  tasksOnTime,
  tasksOverdue,
  totalStoryPoints,
  avgStoryPoints,
  avgLeadTimeHours,
  stuckTaskCount,
  bottleneckCount,
}) {
  let completionScore = 0;
  if (tasksCompleted > 0) {
    const ratio = avgCompleted > 0 ? tasksCompleted / avgCompleted : 1;
    completionScore = Math.min(100, Math.round(ratio * 60 + 20));
  }
  if (tasksCompleted > avgCompleted && avgCompleted > 0) {
    completionScore = Math.min(100, completionScore + 10);
  }

  let timelinessScore = 80;
  const totalWithDeadline = tasksOnTime + tasksOverdue;
  if (totalWithDeadline > 0) {
    timelinessScore = Math.round((tasksOnTime / totalWithDeadline) * 100);
  } else if (tasksCompleted > 0) {
    timelinessScore = 70;
  }

  let velocityScore = 0;
  if (totalStoryPoints > 0) {
    const vRatio = avgStoryPoints > 0 ? totalStoryPoints / avgStoryPoints : 1;
    velocityScore = Math.min(100, Math.round(vRatio * 60 + 20));
  }
  if (avgLeadTimeHours !== null && avgLeadTimeHours < 48) {
    velocityScore = Math.min(100, velocityScore + 10);
  }

  let qualityScore = 100 - stuckTaskCount * 15 - bottleneckCount * 20 - tasksOverdue * 10;
  qualityScore = Math.max(0, Math.min(100, qualityScore));

  const weighted =
    completionScore * 0.3 +
    timelinessScore * 0.25 +
    velocityScore * 0.25 +
    qualityScore * 0.2;
  const finalScore = Math.round(weighted * 2 * 100) / 100;

  let grade = 'F';
  if (finalScore >= 180) grade = 'A+';
  else if (finalScore >= 160) grade = 'A';
  else if (finalScore >= 140) grade = 'B+';
  else if (finalScore >= 120) grade = 'B';
  else if (finalScore >= 100) grade = 'C+';
  else if (finalScore >= 80) grade = 'C';
  else if (finalScore >= 60) grade = 'D';

  return { completionScore, timelinessScore, velocityScore, qualityScore, finalScore, grade };
}

test('Luồng 8: Chấm điểm chính xác cho thành viên hoàn thành tốt và không bị nghẽn', () => {
  const result = calculateProductivityScore({
    tasksCompleted: 4,
    avgCompleted: 2,
    tasksOnTime: 4,
    tasksOverdue: 0,
    totalStoryPoints: 12,
    avgStoryPoints: 6,
    avgLeadTimeHours: 18,
    stuckTaskCount: 0,
    bottleneckCount: 0,
  });

  assert.equal(result.completionScore, 100);
  assert.equal(result.timelinessScore, 100);
  assert.equal(result.velocityScore, 100);
  assert.equal(result.qualityScore, 100);
  assert.equal(result.finalScore, 200);
  assert.equal(result.grade, 'A+');
});

test('Luồng 8: Trừ điểm chất lượng khi có task bị kẹt, bottleneck và quá hạn', () => {
  const result = calculateProductivityScore({
    tasksCompleted: 1,
    avgCompleted: 2,
    tasksOnTime: 0,
    tasksOverdue: 2,
    totalStoryPoints: 2,
    avgStoryPoints: 6,
    avgLeadTimeHours: 72,
    stuckTaskCount: 2,
    bottleneckCount: 1,
  });

  assert.equal(result.qualityScore, 30); // 100 - 2*15 - 1*20 - 2*10 = 30
  assert.ok(result.finalScore < 100);
});

test('Kiểm tra toàn bộ file n8n workflow JSON của member-2 hợp lệ cú pháp', () => {
  const workflowsDir = path.resolve(process.cwd(), '../../n8n-workflows/member-2');
  const files = fs.readdirSync(workflowsDir).filter((f) => f.endsWith('.json'));
  assert.ok(files.length >= 4, 'Phải có đủ 4 file workflow (Luồng 5, 6, 7, 8)');

  for (const file of files) {
    const content = fs.readFileSync(path.join(workflowsDir, file), 'utf-8');
    const parsed = JSON.parse(content);
    assert.ok(Array.isArray(parsed.nodes) && parsed.nodes.length > 0, `${file} phải có nodes`);
    assert.ok(parsed.connections && typeof parsed.connections === 'object', `${file} phải có connections`);
  }
});

