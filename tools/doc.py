"""Đọc kịch bản .docx/.md/.txt ra văn bản thuần (docx: giữ thứ tự đoạn và bảng, bảng thành hàng có dấu |).

  python tools/doc.py "kịch bản.docx" [ra.md]
  python tools/doc.py "truyện dài.docx" --chuong <thư mục>     tách mỗi chương một file ch01.md..., đếm chữ tiếng Việt cho đúng

In kèm vài con số để phân loại: số chữ, các chỗ còn bỏ trống kiểu [điền ...], ước lượng thời lượng khi đọc.
"""
import pathlib, re, sys, zipfile
from xml.etree import ElementTree as ET

sys.stdout.reconfigure(encoding="utf-8")
W = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


def chu(p):
    o = ""
    for e in p.iter():
        o += e.text or "" if e.tag == W + "t" else "\t" if e.tag == W + "tab" else "\n" if e.tag == W + "br" else ""
    return o.strip()


def docx(f):
    ra = []
    for e in ET.fromstring(zipfile.ZipFile(f).read("word/document.xml")).find(W + "body"):
        if e.tag == W + "p":
            k = e.find(f"{W}pPr/{W}pStyle"); t = chu(e); m = re.match(r"(?:Heading|heading|u)(\d)", k.get(W + "val", "")) if k is not None else None
            ra.append(("#" * int(m.group(1)) + " " if m and t else "") + t)
        elif e.tag == W + "tbl":
            for i, r in enumerate(e.iter(W + "tr")):
                o = [" / ".join(x for x in (chu(p) for p in c.iter(W + "p")) if x).replace("\n", " ") for c in r.findall(W + "tc")]
                ra.append("| " + " | ".join(o) + " |")
                if i == 0: ra.append("|" + " --- |" * len(o))
            ra.append("")
    return re.sub(r"\n{3,}", "\n\n", "\n".join(ra))


if __name__ == "__main__":
    f = pathlib.Path(sys.argv[1])
    s = docx(f) if f.suffix.lower() == ".docx" else f.read_text(encoding="utf-8-sig")
    if "--chuong" in sys.argv:
        d = pathlib.Path(sys.argv[sys.argv.index("--chuong") + 1]); d.mkdir(parents=True, exist_ok=True)
        m = list(re.finditer(r"(?im)^#*[ \t]*(?:chương|hồi|phần|chapter)[ \t]+(?:\d+|[ivxlc]+)\b.*$", s))
        if not m: sys.exit("không thấy dòng nào dạng 'Chương 1'; tự chia file rồi chạy lại")
        if s[: m[0].start()].strip(): print("lời mở đầu trước chương 1:", len(s[: m[0].start()].split()), "chữ, không ghi vào chương nào")
        for i, x in enumerate(m):
            than = s[x.end() : m[i + 1].start() if i + 1 < len(m) else None].strip(); n = len(than.split()); tieu = x.group(0).lstrip("# \t").strip()
            (d / f"ch{i + 1:02}.md").write_text(f"# {tieu}\n\n{than}\n", encoding="utf-8"); print(f"ch{i + 1:02}  {n:6} chữ  {n / 3.9 / 60:5.1f} phút nếu đọc hết  {tieu}")
        sys.exit()
    if len(sys.argv) > 2:
        pathlib.Path(sys.argv[2]).write_text(s, encoding="utf-8"); print("ghi", sys.argv[2])
    else: print(s)
    n = len(s.split()); trong = re.findall(r"\[[^\]\n]*(?:điền|TODO|\?\?|…|\.\.\.)[^\]\n]*\]", s, re.I)
    print(f"\n--- {n} chữ · nếu đọc thành tiếng cả chỉ dẫn thì khoảng {n / 3.9 / 60:.1f} phút · chỗ còn trống: {len(trong)}" + "".join(f"\n    {x}" for x in trong[:20]), file=sys.stderr)
