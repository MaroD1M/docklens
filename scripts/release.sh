#!/usr/bin/env sh
set -eu

cd "$(dirname "$0")/.."

VERSION="$(cat VERSION 2>/dev/null || true)"
if [ -z "$VERSION" ]; then
  echo "VERSION 文件为空。"
  exit 1
fi

if ! printf '%s' "$VERSION" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$'; then
  echo "VERSION 必须是类似 0.0.1 的格式。"
  exit 1
fi

if ! command -v git >/dev/null 2>&1; then
  echo "未找到 git。"
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "未找到 node，无法同步 web/package.json 版本。"
  exit 1
fi

if ! git rev-parse --verify HEAD >/dev/null 2>&1; then
  echo "仓库还没有提交。请先提交项目文件，再执行发布。"
  exit 1
fi

if git rev-parse "v${VERSION}" >/dev/null 2>&1; then
  echo "标签 v${VERSION} 已存在。"
  exit 1
fi

if ! grep -Fq "## ${VERSION}" CHANGELOG.md; then
  echo "CHANGELOG.md 中没有 ${VERSION} 条目，请先更新更新日志。"
  exit 1
fi

DIRTY="$(git status --porcelain | grep -vE ' (VERSION|\.env\.example|web/package\.json|web/package-lock\.json|CHANGELOG\.md|README\.md|docker-compose\.synology\.yml|docs/API\.md|SECURITY\.md|\.github/ISSUE_TEMPLATE/bug_report\.yml)$' || true)"
if [ -n "$DIRTY" ]; then
  echo "工作区存在未提交变更，请先提交后再发布："
  echo "$DIRTY"
  exit 1
fi

printf '%s\n' "$VERSION" > VERSION

sed -i.bak "s/^DOCKLENS_VERSION=.*/DOCKLENS_VERSION=${VERSION}/" .env.example
rm -f .env.example.bak

sed -i.bak "s#\\(image: ghcr.io/marod1m/docklens:v\\)[0-9][0-9]*\\.[0-9][0-9]*\\.[0-9][0-9]*#\\1${VERSION}#" README.md
rm -f README.md.bak
sed -i.bak 's/| `DOCKLENS_VERSION` | `[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*` |/| `DOCKLENS_VERSION` | `'"${VERSION}"'` |/' README.md
rm -f README.md.bak

sed -i.bak "s#ghcr.io/marod1m/docklens:v[0-9][0-9]*\\.[0-9][0-9]*\\.[0-9][0-9]*#ghcr.io/marod1m/docklens:v${VERSION}#" docker-compose.synology.yml
rm -f docker-compose.synology.yml.bak

sed -i.bak "s/\"version\": \"[0-9][0-9]*\\.[0-9][0-9]*\\.[0-9][0-9]*\"/\"version\": \"${VERSION}\"/" docs/API.md
rm -f docs/API.md.bak

sed -i.bak "s/固定为 \`v[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\`/固定为 \`v${VERSION}\`/" SECURITY.md
rm -f SECURITY.md.bak

sed -i.bak "s/placeholder: v[0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]* /placeholder: v${VERSION} /" .github/ISSUE_TEMPLATE/bug_report.yml
rm -f .github/ISSUE_TEMPLATE/bug_report.yml.bak

VERSION="$VERSION" node -e '
const fs = require("fs");
const version = process.env.VERSION;
for (const file of ["web/package.json", "web/package-lock.json"]) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  data.version = version;
  if (file.endsWith("package-lock.json") && data.packages && data.packages[""]) {
    data.packages[""].version = version;
  }
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
}
'

FAILED=0

check_exact() {
  file="$1"
  needle="$2"
  if ! grep -Fxq -- "$needle" "$file"; then
    echo "版本一致性检查失败：$file 应为 $needle"
    FAILED=1
  fi
}

check_contains() {
  file="$1"
  needle="$2"
  if ! grep -Fq -- "$needle" "$file"; then
    echo "版本一致性检查失败：$file 未包含 $needle"
    FAILED=1
  fi
}

check_exact VERSION "$VERSION"
check_exact .env.example "DOCKLENS_VERSION=${VERSION}"
check_contains README.md "image: ghcr.io/marod1m/docklens:v${VERSION}"
check_contains README.md '| `DOCKLENS_VERSION` | `'"${VERSION}"'` |'
check_contains docker-compose.synology.yml "image: ghcr.io/marod1m/docklens:v${VERSION}"
check_contains docs/API.md "\"version\": \"${VERSION}\""
check_contains SECURITY.md "固定为 \`v${VERSION}\`"
check_contains .github/ISSUE_TEMPLATE/bug_report.yml "placeholder: v${VERSION} "

if ! VERSION="$VERSION" node -e '
const fs = require("fs");
const version = process.env.VERSION;
let failed = false;
for (const file of ["web/package.json", "web/package-lock.json"]) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  if (data.version !== version) {
    console.error(`版本一致性检查失败：${file} version=${data.version}，应为 ${version}`);
    failed = true;
  }
  if (file.endsWith("package-lock.json") && data.packages && data.packages[""] && data.packages[""].version !== version) {
    console.error(`版本一致性检查失败：${file} packages[""] 版本为 ${data.packages[""].version}，应为 ${version}`);
    failed = true;
  }
}
process.exit(failed ? 1 : 0);
'; then
  FAILED=1
fi

if [ "$FAILED" -ne 0 ]; then
  echo "版本一致性检查未通过，未创建标签。"
  exit 1
fi

git add VERSION .env.example web/package.json web/package-lock.json CHANGELOG.md README.md docker-compose.synology.yml docs/API.md SECURITY.md .github/ISSUE_TEMPLATE/bug_report.yml
if ! git diff --cached --quiet -- VERSION .env.example web/package.json web/package-lock.json CHANGELOG.md README.md docker-compose.synology.yml docs/API.md SECURITY.md .github/ISSUE_TEMPLATE/bug_report.yml; then
  git commit -m "release: v${VERSION}" -- VERSION .env.example web/package.json web/package-lock.json CHANGELOG.md README.md docker-compose.synology.yml docs/API.md SECURITY.md .github/ISSUE_TEMPLATE/bug_report.yml
fi

git tag -a "v${VERSION}" -m "DockLens v${VERSION}"

echo "已创建标签 v${VERSION}。"
echo "下一步："
echo "  git push origin HEAD"
echo "  git push origin v${VERSION}"
