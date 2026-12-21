import QRCode from "qrcode";
import { randomUUID } from "node:crypto";
import { site } from "./services.js";
import PDFDocument from "pdfkit";
import { readFileSync } from "node:fs";
const logo = Buffer.from(
  readFileSync(new URL("./public/palc-logo-white.svg", import.meta.url), "utf8")
    .split("base64,")[1]
    .split('"')[0],
  "base64",
);
const navy = "#0d1325",
  blue = "#3752de",
  cyan = "#52dabb";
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
  if (
    !db
      .prepare("PRAGMA table_info(certificate_designs)")
      .all()
      .some((c) => c.name === "template")
  ) {
    db.exec(
      "ALTER TABLE certificate_designs ADD COLUMN template INTEGER CHECK(template BETWEEN 1 AND 4)",
    );
  }
  db.exec(
    "CREATE TABLE IF NOT EXISTS verification(token TEXT PRIMARY KEY,cert TEXT UNIQUE)",
  );
  const url = (cert) => {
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
  const update = db.prepare(
    "UPDATE certificate_designs SET template=? WHERE certificate=?",
  );
  const lookup = db.prepare(
    "SELECT seq,template FROM certificate_designs WHERE certificate=?",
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
  function current(cert) {
    const { seq, template } = lookup.get(cert);
    return template ?? 1 + ((seq - 1) % 4);
  }
  return {
    current,
    verify(token) {
      const row = db
        .prepare(
          "SELECT data FROM verification JOIN learners ON cert=json_extract(data,'$.cert') WHERE token=?",
        )
        .get(token);
      if (!row)
        return {
          valid: false,
          revoked: !!db
            .prepare("SELECT 1 FROM verification WHERE token=?")
            .get(token),
        };
      const { name, cert, completed, sample } = JSON.parse(row.data);
      return { valid: true, name, cert, completed, sample: !!sample };
    },
    set(cert, design) {
      update.run(design, cert);
    },
    preview(u, res, design) {
      res.type("application/pdf").set("Content-Disposition", "inline");
      draw(u, design, res, url(u.cert));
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
      draw(u, current(u.cert), res, url(u.cert));
    },
  };
}
export function draw(u, design, out, verification) {
  const pdf = new PDFDocument({
    layout: "landscape",
    size: "A4",
    margin: 0,
    info: { Title: "Certificate of Completion • " + u.name },
  });
  pdf.pipe(out);
  const W = pdf.page.width,
    H = pdf.page.height,
    classic = design === 2;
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
    pdf
      .font(
        (classic ? "Times" : "Helvetica") +
          (bold ? "-Bold" : classic ? "-Roman" : ""),
      )
      .fontSize(size);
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
  pdf.rect(0, 0, W, H).fill(classic ? "#fffdf7" : "white");
  if (design === 1) {
    pdf.rect(18, 18, W - 36, 91).fill(navy);
    pdf.image(logo, 341, 36, { width: 160 });
    pdf.rect(18, 109, W - 36, 4).fill(
      pdf
        .linearGradient(18, 109, W - 18, 109)
        .stop(0, cyan)
        .stop(0.5, blue)
        .stop(1, "#9371ff"),
    );
    label(heading, 30, 146, W - 60, 32, true);
    label("Proudly presented to", 20, 210, W - 40, 13, false, "#505973");
    label(u.name, 63, 255, W - 126, 43, true, blue);
    line(198, 311, 446, "#d6dbe4");
    label(
      "for successfully completing the PalC Networks employee onboarding program, with",
      20,
      346,
      W - 40,
      13,
    );
    label("all modules and assignments passed.", 20, 369, W - 40, 13);
    for (const radius of [35, 38])
      pdf
        .circle(W / 2, 447, radius)
        .lineWidth(1.4)
        .stroke(blue);
    label("100%", W / 2 - 35, 432, 70, 20, true, blue);
    label("Complete", W / 2 - 35, 455, 70, 9, false, blue);
    details(515, [
      [38, 200],
      [285, 240],
      [563, 240],
    ]);
  } else if (classic) {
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
  } else if (design === 3) {
    pdf
      .polygon([536, 16], [822, 16], [822, H - 16], [651, H - 16])
      .fill("#4665ff");
    pdf.polygon([558, 16], [826, 16], [826, H - 16], [673, H - 16]).fill(navy);
    pdf.image(logo, 654, 48, { width: 142 });
    label("Certificate", 55, 58, 440, 44, true, navy, "left");
    label("of Completion", 55, 106, 440, 44, true, navy, "left");
    label("Presented to", 55, 270, 430, 12, false, "#555d76", "left");
    label(u.name, 55, 301, 505, 37, true, blue, "left");
    label(body, 55, 363, 505, 13, false, navy, "left");
    label(end, 55, 386, 505, 13, false, navy, "left");
    details(
      519,
      [
        [55, 106],
        [175, 146],
        [337, 263],
      ],
      "left",
    );
  } else {
    label(heading, 62, 52, 730, 37, true, navy, "left");
    pdf.rect(62, 165, 4, 127).fill("#4665ff");
    label("This certifies that", 87, 169, 660, 13, false, "#555d76", "left");
    label(u.name, 87, 197, 664, 40, true, blue, "left");
    label(body, 87, 253, 661, 14, false, navy, "left");
    label(end, 87, 275, 661, 14, false, navy, "left");
    details(
      368,
      [
        [62, 130],
        [215, 147],
        [390, 320],
      ],
      "left",
    );
    for (const [d, c] of [
      [0, "#4665ff"],
      [13, navy],
    ])
      pdf
        .moveTo(16, 481 + d)
        .bezierCurveTo(220, 427 + d, 538, 459 + d, 826, 490 + d)
        .lineTo(826, 580)
        .lineTo(16, 580)
        .closePath()
        .fill(c);
    pdf.image(logo, 63, 514, { width: 145 });
    for (let i = 0; i < 8; i++) {
      const x = 314 + 70 * i,
        y = i % 2 ? 523 : 556;
      if (i)
        pdf
          .moveTo(x - 70, i % 2 ? 556 : 523)
          .lineTo(x, y)
          .lineWidth(1)
          .stroke("#506cce");
      pdf.circle(x, y, 5).fill(cyan);
    }
  }
  const inset = design === 1 ? 18 : classic ? 21 : 16;
  pdf
    .rect(inset, inset, W - inset * 2, H - inset * 2)
    .lineWidth(classic ? 2.5 : 1.3)
    .stroke(classic ? "#d8c9a8" : navy);
  if (verification) {
    const qr = QRCode.create(verification, {
      errorCorrectionLevel: "M",
    }).modules;
    const [x, y] = [
      [707, 151],
      [700, 60],
      [711, 450],
      [681, 318],
    ][design - 1];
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
    label(
      "Scan to verify",
      x,
      y + 93,
      92,
      10,
      true,
      design === 3 ? "white" : navy,
    );
  }
  pdf.end();
}
