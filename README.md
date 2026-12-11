# Free Model 3D

Thư viện chia sẻ mô hình 3D miễn phí: HTML/CSS/JS thuần + Three.js, dữ liệu là JSON, triển khai miễn phí bằng GitHub Pages (không cần thẻ ngân hàng). Cấu trúc dùng đường dẫn tương đối nên chuyển sang Cloudflare Pages không cần sửa code.

## Cách hoạt động
```
models/<model-id>/{model.glb, preview.jpg, metadata.json}
        │  node scripts/generate-models.js  (chạy tự động trong GitHub Actions)
        ▼
data/models.json  ──►  index.html (danh sách, tìm kiếm, lọc)
                  └──►  model.html?id=<model-id>  (một template dùng chung + viewer Three.js)
```
Không có HTML riêng cho từng model. Three.js chỉ được nạp ở `model.html`, và file GLB chỉ tải khi người dùng bấm **Xem 3D**.

## Chạy thử trên máy
Cần Node.js 18+ (chỉ để chạy script, không cần `npm install`).
```bash
node scripts/generate-models.js     # kiểm tra + tạo data/models.json
npx serve .                         # hoặc: python3 -m http.server 8000
```
Mở http://localhost:8000 (mở trực tiếp file:// sẽ không tải được JSON/module).
Trên Termux/điện thoại: `pkg install nodejs` rồi chạy hai lệnh trên.

## Thêm model mới (không sửa HTML)
1. Tạo thư mục `models/<model-id>/` (id: chữ thường, số, dấu `-`; trùng tên thư mục).
2. Bỏ vào đó `model.glb`, `preview.jpg` (khuyến nghị 640×480, <600 KB) và `metadata.json`:
```json
{
  "id": "ancient-tree",
  "name": "Ancient Tree",
  "description": "A detailed ancient tree model.",
  "author": "Free Model 3D",
  "category": "Nature",
  "format": ["GLB"],
  "model": "model.glb",
  "preview": "preview.jpg",
  "license": "CC-BY-NC-4.0",
  "featured": false,
  "date": "2026-12-07",
  "tags": ["tree"]
}
```
Bắt buộc: `id, name, description, author, category, format, model, preview, license`. Tùy chọn: `featured, date (YYYY-MM-DD, dùng để sắp "Latest"), tags, source, files` (file phụ cho glTF rời: `.bin`, texture).
3. `git add . && git commit -m "Add ancient-tree" && git push`. GitHub Actions tự kiểm tra, tạo `models.json` và triển khai.

Script **không bịa dữ liệu**: thiếu trường nào sẽ báo đích danh, ví dụ
`✖ [ancient-tree] thiếu trường bắt buộc trong metadata.json: license, author` rồi bỏ model đó (workflow báo đỏ). Số tam giác, số đỉnh, kích thước và dung lượng được **đọc trực tiếp từ file GLB**, không nhập tay.

## Triển khai GitHub Pages
1. Tạo repo trên GitHub, push toàn bộ thư mục này lên nhánh `main`.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Workflow `.github/workflows/deploy.yml` chạy khi có thay đổi ở `models/`, `scripts/`, `assets/`, `*.html`. Trên Pull Request chỉ kiểm tra, không deploy.
Trang sẽ ở `https://<user>.github.io/<repo>/` (mọi đường dẫn đều tương đối nên chạy được ở thư mục con).

## Cloudflare Pages (sau này)
Kết nối repo, **Build command:** `node scripts/generate-models.js`, **Output directory:** `/` (thư mục gốc). Không cần đổi mã.

## Bảo mật và giới hạn
- `model` và `preview` chỉ là **tên file trong chính thư mục model**; có `/`, `\`, `..`, symlink hoặc file không tồn tại đều bị từ chối. Không thể trỏ tới đường dẫn tùy ý hoặc URL ngoài.
- Kiểm tra phần mở rộng (glb/gltf/zip; preview jpg/png/webp), header GLB và JSON; file model không bao giờ được thực thi.
- Giới hạn: lỗi nếu model > 90 MB (GitHub chặn 100 MB); cảnh báo nếu > 25 MB hoặc preview > 600 KB.
- Dữ liệu metadata luôn được hiển thị bằng `textContent`, không dùng `innerHTML` (chống XSS). Không có token/API key nào trong frontend.
- Website không nén hoặc sửa model của bạn.
- Chưa có upload công khai (chỉ quản trị viên thêm qua repo).

## Viewer
Xoay/zoom/pan bằng chuột và cảm ứng, nút Reset, Wireframe, Tự xoay, thanh tiến trình, thông báo lỗi nếu không tải được, giới hạn pixel ratio trên điện thoại, tạm dừng render khi tab ẩn hoặc viewer ra khỏi màn hình. Three.js r160 được đặt sẵn trong `assets/vendor/three` (không phụ thuộc CDN). Model nén Draco/KTX2/Meshopt chưa hỗ trợ: hãy xuất GLB không nén hoặc bổ sung decoder vào `model-page.js`.



## Giấy phép
Mã nguồn: MIT. Model: theo `license` của từng model, mặc định **CC BY-NC 4.0** (phi thương mại, được chỉnh sửa/chia sẻ lại, phải ghi công). Model cộng đồng sau này phải do người đăng chọn giấy phép và xác nhận quyền chia sẻ; model không rõ nguồn gốc không được tự gắn giấy phép.

## Báo lỗi
Nút **⚑ Báo lỗi model này** (trang model, kèm thông báo lỗi viewer) và liên kết **Báo lỗi / góp ý** ở footer mở trang tạo Issue của repo với nội dung chẩn đoán điền sẵn (model, trình duyệt, màn hình, GPU, thông báo lỗi). Không gửi gì tự động, không cần backend hay token; người báo xem lại rồi tự bấm Submit (cần tài khoản GitHub miễn phí). Đổi repo nhận báo lỗi bằng hằng số `REPO` ở đầu `assets/js/common.js`. Xem báo lỗi ở tab **Issues** của repo.
Lưu ý: khi sửa JS/CSS, tăng số `?v=` trong các file `.html` để trình duyệt tải bản mới.

## Thêm model bằng 1 lệnh (tự động)
```bash
node scripts/add-model.js duong/dan/ten-file.glb --name "Ancient Tree" --desc "Mô tả model" --category Nature
git add -A && git commit -m "Add ancient-tree" && git push
```
Script tạo `models/<id>/`, tự **nén ZIP** nếu file > 8 MB (hoặc `--zip`), ghi `metadata.json` (tác giả mặc định "Free Model 3D", giấy phép mặc định CC-BY-NC-4.0, ngày hôm nay), rồi chạy kiểm tra. Tùy chọn: `--author --license --id --tags a,b --featured --preview anh.jpg --up z --extra file.mtl,tex.png --no-zip`. Thiếu `--name/--desc/--category` thì dừng, không tự bịa.
**Preview tự động:** nếu không truyền `--preview`, khi bạn push, GitHub Actions tự chụp ảnh preview bằng chính viewer (Chromium headless) rồi commit lại vào repo (`[skip ci]`). Nhớ `git pull` trước lần push kế tiếp. (Trên Termux không chạy Chromium được nên việc này làm trên GitHub.)

## Định dạng hỗ trợ
| Định dạng | Ghi chú |
|---|---|
| GLB / glTF | Khuyến nghị. glTF rời cần `.bin`/texture (liệt kê trong `files` hoặc đóng ZIP) |
| OBJ (+MTL, texture) | Nên đóng ZIP cùng `.mtl` và ảnh (`--extra`) |
| STL | Mặc định coi là trục Z hướng lên (tự xoay); đổi bằng `"upAxis": "y"` |
| PLY | Hỗ trợ màu đỉnh; mặc định Z-up |
| FBX | **Thử nghiệm**: xem được nhưng chưa đọc được số tam giác/kích thước (hiện "—"); chưa được kiểm thử với file FBX thật |
| ZIP | Chứa đúng 1 file model + file phụ `.mtl .bin .png .jpg .webp` (tên phẳng, không thư mục) |
Số tam giác/đỉnh/kích thước được đọc trực tiếp từ file (GLB, glTF, OBJ, STL, PLY); thiếu thì hiển thị "—", không đoán.

## Đếm lượt tải & khách truy cập (miễn phí)
Dùng [GoatCounter](https://www.goatcounter.com): miễn phí cho dự án phi thương mại, không cookie, không cần thẻ.
1. Đăng ký tại goatcounter.com, chọn mã (ví dụ `freemodel3d`) → web thống kê ở `https://freemodel3d.goatcounter.com`.
2. Vào **Settings → tick "Allow adding visitor counts on your website"** (để web hiển thị số công khai) → Save.
3. Mở `assets/js/config.js`, điền `goatcounter: 'freemodel3d'`, tăng số `?v=` trong các file `.html`, commit và push.
4. **Không tính lượt của bạn:** trên mỗi trình duyệt/thiết bị của bạn, mở một lần `https://<web>/?owner=1` (lưu trong trình duyệt; tắt bằng `?owner=0`). Tab ẩn danh không lưu được nên sẽ bị tính. Web cũng bỏ qua localhost và người bật "Do Not Track".
Web gửi: lượt xem trang chủ/About/mỗi model (`/m/<id>`) và sự kiện tải (`/dl/<id>`); hiển thị số lượt tải + lượt xem trên trang model và tổng khách ở footer. Số liệu chi tiết xem trên dashboard GoatCounter. Người dùng cài trình chặn quảng cáo/theo dõi có thể không được tính, nên số là gần đúng. Nếu chưa điền mã, mọi tính năng đếm tắt hoàn toàn.

## Model nặng: đóng gói ZIP (giữ nguyên 100% chất lượng)
Để model chi tiết cao nhẹ hơn mà **không giảm mặt/chất lượng**, nén `model.glb` thành `model.zip` (deflate, không mất dữ liệu; thường nhỏ hơn 3–4 lần) và đặt `"model": "model.zip"`, `"format": ["GLB"]` trong metadata.
- ZIP phải chứa **đúng 1 file `.glb`** ở thư mục gốc (không thư mục con, tên chỉ gồm chữ, số, `.`, `_`, `-`).
- Nút Download tải về ZIP; viewer tự tải ZIP và giải nén ngay trong trình duyệt (dùng fflate, đặt sẵn trong `assets/vendor/fflate`).
- Script đọc GLB bên trong để lấy số tam giác/kích thước thật; chặn zip-bomb (giới hạn 300 MB sau giải nén).
- `zip -9 model.zip model.glb` rồi xóa `model.glb` khỏi thư mục model.

## Model mẫu
`models/ancient-oak` (631 nghìn tam giác) và `models/pirate-island` (1,06 triệu tam giác) do dự án tự tạo, đều dạng ZIP, dùng làm ví dụ. Model rất nặng có thể chậm trên máy yếu; luôn tải được file về.

## SEO và chia sẻ link (trang tĩnh cho từng model)
Sau khi thêm/sửa model, chạy thêm:
```bash
node scripts/generate-models.js && node scripts/build-seo.js
```
Lệnh thứ hai tạo `m/<id>.html` (tiêu đề, mô tả, ảnh xem trước, dữ liệu có cấu trúc cho Google) và `sitemap.xml`. Hãy commit cả thư mục `m/` và `sitemap.xml`.
Link nên chia sẻ: `https://uyen11a1-star.github.io/Free-Model-3D/m/<id>.html`. Link cũ `model.html?id=<id>` vẫn chạy.
