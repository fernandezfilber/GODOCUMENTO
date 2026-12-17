import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const plans = [
    {
      code: "FREE",
      name: "Gratis",
      pricePen: 0,
      maxContractsPerMonth: 3,
      maxConversionsPerMonth: 5,
      maxStorageBytes: BigInt(100 * 1024 * 1024), // 100 MB
      hasWatermark: true,
      customBranding: false,
      electronicSignature: true,
      isPopular: false,
    },
    {
      code: "PERSONAL",
      name: "Personal",
      pricePen: 19.9,
      maxContractsPerMonth: 30,
      maxConversionsPerMonth: 50,
      maxStorageBytes: BigInt(2 * 1024 * 1024 * 1024), // 2 GB
      hasWatermark: false,
      customBranding: false,
      electronicSignature: true,
      isPopular: false,
    },
    {
      code: "PRO",
      name: "Profesional",
      pricePen: 39.9,
      maxContractsPerMonth: 150,
      maxConversionsPerMonth: 200,
      maxStorageBytes: BigInt(10 * 1024 * 1024 * 1024), // 10 GB
      hasWatermark: false,
      customBranding: true,
      electronicSignature: true,
      isPopular: true,
    },
    {
      code: "ENTERPRISE",
      name: "Empresa",
      pricePen: 79.9,
      maxContractsPerMonth: 1000,
      maxConversionsPerMonth: 1000,
      maxStorageBytes: BigInt(50 * 1024 * 1024 * 1024), // 50 GB
      hasWatermark: false,
      customBranding: true,
      electronicSignature: true,
      isPopular: false,
    },
  ];

  for (const plan of plans) {
    await prisma.plan.upsert({
      where: { code: plan.code },
      update: plan,
      create: plan,
    });
  }

  const templates = [
    {
      code: "INTERNET_SERVICE",
      name: "Prestación de Servicio de Internet",
      description:
        "Ideal para proveedores ISP e instaladores de redes de fibra óptica o inalámbrica.",
      category: "Telecomunicaciones",
      isPremium: false,
      defaultClausesJson: [
        {
          title: "1. Objeto del Contrato",
          body: "LA EMPRESA se obliga a prestar al CLIENTE el servicio de acceso a Internet de banda ancha en el domicilio señalado, conforme a la velocidad y condiciones técnicas contratadas.",
        },
        {
          title: "2. Condiciones del Servicio",
          body: "El servicio estará disponible de forma continua las 24 horas del día, salvo mantenimientos programados o causas de fuerza mayor debidamente comunicadas.",
        },
        {
          title: "3. Obligaciones de las Partes",
          body: "EL CLIENTE se compromete a abonar puntualmente la tarifa mensual acordada y a cuidar los equipos instalados en calidad de comodato o venta según corresponda.",
        },
        {
          title: "4. Duración y Vigencia",
          body: "El presente contrato entra en vigencia desde su firma y tendrá el plazo acordado, pudiendo renovarse automáticamente salvo aviso previo de 15 días.",
        },
      ],
      requiredFieldsJson: ["clientName", "clientDocNumber", "clientEmail", "amount", "durationMonths"],
    },
    {
      code: "GENERAL_SERVICES",
      name: "Locación / Prestación de Servicios",
      description: "Contrato versátil para servicios profesionales, consultorías o soporte técnico.",
      category: "Servicios",
      isPremium: false,
      defaultClausesJson: [
        {
          title: "1. Objeto",
          body: "El prestador se obliga a ejecutar los servicios profesionales descritos con autonomía técnica y conforme a los estándares acordados.",
        },
        {
          title: "2. Retribución Económica",
          body: "Por los servicios prestados, el cliente abonará el monto pactado contra la entrega del comprobante correspondiente.",
        },
        {
          title: "3. Confidencialidad",
          body: "Ambas partes se obligan a mantener estricta reserva sobre la información comercial y técnica intercambiada durante la ejecución del servicio.",
        },
      ],
      requiredFieldsJson: ["clientName", "clientDocNumber", "clientEmail", "amount"],
    },
    {
      code: "CCTV_MAINTENANCE",
      name: "Instalación y Mantenimiento de Cámaras",
      description: "Diseñado para instaladores de seguridad electrónica, CCTV y alarmas.",
      category: "Seguridad",
      isPremium: false,
      defaultClausesJson: [
        {
          title: "1. Alcance Técnico",
          body: "Comprende la instalación, configuración y puesta en marcha del sistema de videovigilancia y monitoreo remoto en el inmueble del cliente.",
        },
        {
          title: "2. Garantía y Soporte",
          body: "Los trabajos de instalación cuentan con garantía técnica según el plazo especificado y cobertura frente a fallas de montaje.",
        },
        {
          title: "3. Privacidad y Uso de Imágenes",
          body: "El cliente es único responsable por el uso y resguardo de las grabaciones conforme a la normativa de protección de datos personales vigente.",
        },
      ],
      requiredFieldsJson: ["clientName", "clientDocNumber", "clientEmail", "amount"],
    },
    {
      code: "RENTAL_AGREEMENT",
      name: "Contrato de Alquiler",
      description: "Arrendamiento de inmueble, oficina o equipamiento comercial.",
      category: "Inmobiliario",
      isPremium: true,
      defaultClausesJson: [
        {
          title: "1. Objeto del Arrendamiento",
          body: "El arrendador cede temporalmente el uso del bien descrito a favor del arrendatario para el destino exclusivo autorizado.",
        },
        {
          title: "2. Renta y Garantía",
          body: "El arrendatario pagará puntualmente la renta mensual en la fecha acordada y mantendrá el inmueble en buen estado de conservación.",
        },
      ],
      requiredFieldsJson: ["clientName", "clientDocNumber", "clientEmail", "amount", "durationMonths"],
    },
  ];

  for (const tpl of templates) {
    await prisma.contractTemplate.upsert({
      where: { code: tpl.code },
      update: tpl,
      create: tpl,
    });
  }

  console.log("goDocumento seed completed: plans and contract templates ready.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
