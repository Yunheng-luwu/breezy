"""
松序 Breezith B2 - 打包 standalone 部署产物
用法: python tar_deploy.py
产出: breezith-b2.tar.gz（standalone + .next/static + public）
"""
import os
import shutil
import subprocess
import tarfile
import tempfile

ROOT = os.path.dirname(os.path.abspath(__file__))
STANDALONE = os.path.join(ROOT, ".next", "standalone")
STATIC = os.path.join(ROOT, ".next", "static")
PUBLIC = os.path.join(ROOT, "public")
OUT = os.path.join(ROOT, "breezith-b2.tar.gz")


def restore_missing_tracked():
    """打包前恢复工作区中缺失的 git 跟踪文件，避免漏打包静态资源。

    历史教训：breezy-b2/public/img/banners 等资源曾因工作区磁盘文件
    意外缺失（git 中一直存在）导致 tar 漏打包、部署后 404。此步骤在
    打包前自动从 HEAD 补回 breezy-b2/ 下所有缺失的被跟踪文件。
    """
    try:
        r = subprocess.run(
            ["git", "ls-files", "-d"],
            cwd=ROOT, capture_output=True, text=True, timeout=30,
        )
    except Exception as e:
        print(f"[git] 跳过缺失文件检查: {e}")
        return
    if r.returncode != 0:
        print(f"[git] 跳过缺失文件检查（非 git 仓库或出错）: {r.stderr.strip()}")
        return
    # cwd=breezy-b2，git 输出的是相对 breezy-b2 的缺失文件路径，无需前缀过滤
    missing = [f for f in r.stdout.splitlines() if f.strip()]
    if not missing:
        return
    print(f"[git] 发现 {len(missing)} 个缺失的跟踪文件，从 HEAD 恢复 ...")
    for i in range(0, len(missing), 50):
        chunk = missing[i:i + 50]
        subprocess.run(
            ["git", "checkout", "HEAD", "--", *chunk],
            cwd=ROOT, capture_output=True, text=True, timeout=60,
        )
    for f in missing[:10]:
        print(f"  恢复: {f}")
    if len(missing) > 10:
        print(f"  ... 共 {len(missing)} 个")


def ensure_wasm():
    """把 onnxruntime-web 的 wasm 同步到 public/onnx-wasm（RAG 浏览器端推理用，不依赖外部 CDN）。
    public/onnx-wasm 被 gitignore，部署时由本函数从 node_modules 生成。"""
    src = os.path.join(ROOT, "node_modules", "onnxruntime-web", "dist")
    dst = os.path.join(PUBLIC, "onnx-wasm")
    if not os.path.isdir(src):
        print("⚠ 未找到 node_modules/onnxruntime-web/dist，跳过 wasm 同步")
        return
    os.makedirs(dst, exist_ok=True)
    for name in os.listdir(src):
        if name.endswith(".wasm"):
            shutil.copy2(os.path.join(src, name), os.path.join(dst, name))
    print("已同步 onnxruntime wasm → public/onnx-wasm")


def main():
    restore_missing_tracked()
    ensure_wasm()
    if not os.path.isdir(STANDALONE):
        raise SystemExit("未找到 .next/standalone，请先执行 npm run build")

    with tempfile.TemporaryDirectory() as stage:
        # 1. standalone 主体
        print("复制 standalone ...")
        shutil.copytree(STANDALONE, stage, dirs_exist_ok=True)

        # 2. .next/static（standalone 不含静态资源）
        next_dir = os.path.join(stage, ".next")
        os.makedirs(next_dir, exist_ok=True)
        if os.path.isdir(STATIC):
            print("复制 .next/static ...")
            shutil.copytree(STATIC, os.path.join(next_dir, "static"), dirs_exist_ok=True)

        # 3. public（图片/动画/AI 模型等）
        if os.path.isdir(PUBLIC):
            print("复制 public ...")
            shutil.copytree(PUBLIC, os.path.join(stage, "public"), dirs_exist_ok=True)

        # 4. 打包
        if os.path.exists(OUT):
            os.remove(OUT)
        print(f"打包 {OUT} ...")
        with tarfile.open(OUT, "w:gz") as tar:
            for name in os.listdir(stage):
                tar.add(os.path.join(stage, name), arcname=name)

    size = os.path.getsize(OUT) / 1024 / 1024
    print(f"完成: {OUT} ({size:.1f} MB)")


if __name__ == "__main__":
    main()
