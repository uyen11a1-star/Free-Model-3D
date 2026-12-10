/* Cấu hình web. Sửa file này rồi tăng số ?v= trong các file .html để trình duyệt nạp bản mới. */
window.FM_CONFIG = {
  repo: 'uyen11a1-star/Free-Model-3D',   // repo nhận báo lỗi (Issues)
  // Máy chủ nhận model cộng đồng (Supabase). URL và khóa publishable là thông tin CÔNG KHAI, được phép nằm trong mã web.
  // Tuyệt đối KHÔNG dán khóa 'secret' / 'service_role' vào đây.
  supabase: { url: 'https://decmkowbglfztkkytdct.supabase.co', key: 'sb_publishable_XacGfQ0klvO-Xh5jMpl88A_EZVtpEcS' },
  goatcounter: ''                         // mã GoatCounter, ví dụ 'freemodel3d' (xem README mục "Đếm lượt tải & khách"). Để trống = tắt đếm.
};
