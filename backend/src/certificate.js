import QRCode from "qrcode";
import { randomUUID } from "node:crypto";
import { site } from "./services.js";
import PDFDocument from "pdfkit";
import { readFileSync } from "node:fs";
const logo = Buffer.from(
  readFileSync(new URL("../../frontend/public/palc-logo-white.svg", import.meta.url), "utf8")
    .split("base64,")[1]
    .split('"')[0],
  "base64",
);
const navy = "#0d1325";
const dateFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "long",
  year: "numeric",
});

export function certificateRegistry(db) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS certificate_designs (seq INTEGER PRIMARY KEY AUTOINCREMENT, certificate TEXT UNIQUE NOT NULL)",
  );
  db.exec(
    "CREATE TABLE IF NOT EXISTS verification(token TEXT PRIMARY KEY,cert TEXT UNIQUE)",
  );
  const url = (cert) => {
    if (
      !process.env.PUBLIC_URL ||
      ["localhost", "127.0.0.1", "[::1]", "0.0.0.0"].includes(
        new URL(site).hostname,
      )
    )
      return;
    db.prepare("INSERT OR IGNORE INTO verification VALUES (?,?)").run(
      randomUUID(),
      cert,
    );
    return (
      site +
      "/#verify/" +
      db.prepare("SELECT token FROM verification WHERE cert=?").get(cert).token
    );
  };
  const lookup = db.prepare(
    "SELECT seq FROM certificate_designs WHERE certificate=?",
  );
  const add = db.prepare(
    "INSERT INTO certificate_designs(certificate) VALUES (?)",
  );
  function number(cert) {
    return lookup.get(cert)?.seq ?? Number(add.run(cert).lastInsertRowid);
  }
  for (const { cert } of db
    .prepare(
      "SELECT json_extract(data,'$.cert') cert FROM learners WHERE json_extract(data,'$.cert') IS NOT NULL ORDER BY json_extract(data,'$.completed'),id",
    )
    .all())
    number(cert);
  return {
    verify(token) {
      const row = db
        .prepare(
          "SELECT data FROM verification JOIN learners ON cert=json_extract(data,'$.cert') WHERE token=?",
        )
        .get(token);
      if (!row)
        return {
          valid: false,
          // A certificate of someone who was removed is not found, rather than revoked.
          revoked: !!db
            .prepare(
              `SELECT 1 FROM verification JOIN learners ON
                cert=json_extract(data,'$.revoked.cert') OR EXISTS(
                  SELECT 1 FROM json_each(data,'$.previousCertificates')
                  WHERE json_extract(value,'$.cert')=cert)
              WHERE token=?`,
            )
            .get(token),
        };
      const { name, cert, completed, sample } = JSON.parse(row.data);
      return { valid: true, name, cert, completed, sample: !!sample };
    },
    preview(u, res) {
      res.type("application/pdf").set("Content-Disposition", "inline");
      draw(u, res, url(u.cert));
    },
    issue(time) {
      let next = db
        .prepare("SELECT coalesce(max(seq),0)+1 n FROM certificate_designs")
        .get().n;
      let cert;
      do {
        cert =
          "PALC-ONB-" +
          dateFmt.format(time).slice(-4) +
          "-" +
          String(next++).padStart(4, "0");
      } while (lookup.get(cert));
      number(cert);
      return cert;
    },
    download(u, res) {
      res.attachment("PalC-" + u.id + "-certificate.pdf");
      draw(u, res, url(u.cert));
    },
  };
}
export function draw(u, out, verification) {
  const pdf = new PDFDocument({
    layout: "landscape",
    size: "A4",
    margin: 0,
    info: { Title: "Certificate of Completion • " + u.name },
  });
  pdf.pipe(out);
  const W = pdf.page.width,
    H = pdf.page.height;
  function label(
    value,
    x,
    y,
    w,
    size,
    bold = false,
    color = navy,
    align = "center",
  ) {
    pdf.font(bold ? "Times-Bold" : "Times-Roman").fontSize(size);
    const fit = Math.min(
      size,
      (size * w) / Math.max(1, pdf.widthOfString(value)),
    );
    pdf
      .fontSize(fit)
      .fillColor(color)
      .text(value, x, y + (size - fit) / 2, {
        width: w,
        align,
        lineBreak: false,
      });
  }
  function line(x, y, w, col) {
    pdf
      .moveTo(x, y)
      .lineTo(x + w, y)
      .lineWidth(1)
      .stroke(col);
  }
  function details(y, cols, align = "center") {
    const fields = [
      ["Employee ID", u.id],
      ["Date of completion", dateFmt.format(u.completed)],
      ["Certificate ID", u.cert],
    ];
    fields.forEach(([key, v], i) => {
      const [x, w] = cols[i];
      label(key, x, y, w, 10, false, "#52596e", align);
      label(v, x, y + 16, w, 12, true, navy, align);
    });
  }
  const heading = "Certificate of Completion";
  const body =
    "has successfully completed the PalC Networks employee onboarding program,";
  const end = "passing all modules and assignments.";
  pdf.rect(0, 0, W, H).fill("#fffdf7");
  pdf.roundedRect(328, 48, 186, 72, 6).fill(navy);
  pdf.image(logo, 350, 60, { width: 142 });
  label(heading, 40, 167, W - 80, 36, true);
  label("This is to certify that", 40, 253, W - 80, 14);
  label(u.name, 65, 314, W - 130, 40);
  line(214, 363, 414, "#d9cbaa");
  label(body, 30, 413, W - 60, 14);
  label(end, 30, 434, W - 60, 14);
  details(
    498,
    [
      [78, 196],
      [327, 190],
      [565, 219],
    ],
    "left",
  );
  pdf
    .rect(21, 21, W - 42, H - 42)
    .lineWidth(2.5)
    .stroke("#d8c9a8");
  if (verification) {
    const qr = QRCode.create(verification, {
      errorCorrectionLevel: "M",
    }).modules;
    const [x, y] = [700, 60];
    const unit = 92 / (qr.size + 8);
    pdf.rect(x, y, 92, 92).fill("white");
    for (let i = 0; i < qr.size; i++)
      for (let j = 0; j < qr.size; j++)
        if (qr.get(i, j))
          pdf.rect(
            x + (j + 4) * unit,
            y + (i + 4) * unit,
            unit + 0.05,
            unit + 0.05,
          );
    pdf.fill(navy);
    label("Scan to verify", x, y + 93, 92, 10, true, navy);
  }
  pdf.end();
}
