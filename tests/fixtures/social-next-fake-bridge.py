"""Offline subprocess used only by the isolated Next worker check. No network imports."""
import json
import os
import sys
from pathlib import Path
from urllib.parse import urlsplit

url = urlsplit(os.environ.get("DATABASE_URL", ""))
if (os.environ.get("SOCIAL_NEXT_FAKE_BRIDGE") != "true" or
        url.hostname != "127.0.0.1" or url.path != "/novasite_social_next_test" or
        os.environ.get("SOCIAL_NEXT_TEST") != "true"):
    raise SystemExit("isolated test required")
request = json.load(sys.stdin)
identities = {"douyin": "fixture-dy", "wechat": "fixture-wx",
              "kuaishou": "fixture-ks", "xiaohongshu": "fixture-xhs"}
platform = request["platform"]
if platform not in identities or request["tenantId"] != 1:
    raise SystemExit("invalid fixture target")
if request["action"] == "identity":
    result = {"state": "connected", "externalId": identities[platform], "nickname": "隔离账号"}
elif request["action"] == "inspect-result" and platform in ("kuaishou", "xiaohongshu"):
    if request.get("expectedExternalId") != identities[platform]:
        raise SystemExit("invalid fixture identity")
    link = ("https://www.kuaishou.com/short-video/fixture123" if platform == "kuaishou" else
            "https://www.xiaohongshu.com/explore/fixture123")
    result = {"state": "matched", "candidateUrl": link}
elif request["action"] == "publish":
    if (request.get("expectedExternalId") != identities[platform] or
            not Path(request["file"]).is_file()):
        raise SystemExit("invalid fixture publication")
    with open(os.environ["SOCIAL_NEXT_FAKE_LOG"], "a", encoding="utf-8") as log:
        log.write(json.dumps({"platform": platform, "action": "publish"}) + "\n")
    print("NOVASITE_SOCIAL_STAGE=upload", flush=True)
    calls = [json.loads(line) for line in Path(os.environ["SOCIAL_NEXT_FAKE_LOG"]).read_text().splitlines()]
    if os.environ.get("SOCIAL_NEXT_DOMESTIC_AUTO_TEST") == "true" and platform in ("kuaishou", "xiaohongshu"):
        if not request.get("workbenchConfirmedTargetId") or request.get("publicVisibilityRequested") is not True:
            raise SystemExit("missing workbench confirmation")
        result = {"state": "published", "platformAck": True, "publicVisibilityConfirmed": True}
    elif platform == "douyin" and sum(c["platform"] == platform for c in calls) == 1:
        result = {"state": "failed", "definitelyNotSubmitted": True, "retryable": False,
                  "reason": "模拟上传失败，尚未提交"}
    else:
        result = {"state": "unknown", "reason": "模拟平台已接收，等待核实"}
else:
    raise SystemExit("unsupported fixture action")
print("NOVASITE_SOCIAL_RESULT=" + json.dumps(result), flush=True)
