import type { Article, Block, Card, LinkItem, Page } from "./content";

const S3 = "https://www-cdn.trinasolar.com/wwwstorage/sites/3/";
const EN_MOD = "https://www-cdn.trinasolar.com/wwwstorage/public/images/en-glb/module/";

function card(
  title: string,
  text: string,
  image: string,
  links: LinkItem[] = [],
): Card {
  return { title, text, image, video: "", links };
}

function block(
  partial: Partial<Block> & { title: string; mode?: string },
): Block {
  return {
    title: partial.title,
    text: partial.text ?? [],
    image: partial.image ?? "",
    video: partial.video ?? "",
    links: partial.links ?? [],
    items: partial.items ?? [],
    mode: partial.mode ?? "",
    metrics: partial.metrics,
    mobileImage: partial.mobileImage,
  };
}

const downloadBanner = (image: string, href = "/template-demo/trinasolar-energy-v1/en/download/"): Block =>
  block({
    title: "Download Center",
    text: [
      "Access product brochures, technical datasheets, installation manuals, certifications, and global warranty documents.",
    ],
    image,
    links: [{ title: "Explore Downloads", href }],
  });

export const globalPages: Record<string, Page> = {
  // 1. Smart Energy Solutions — Centralized Solutions
  "/template-demo/trinasolar-energy-v1/en/centralized-solution/": {
    key: "centralized-solution",
    title: "Centralized Power Station Solutions",
    banner: block({
      title: "Centralized Power Station Solutions",
      text: [
        "Trinasolar's Centralized Power Station Solutions leverage global presence and all-scenario coverage to deliver reliable, high-yield utility-scale power plants worldwide.",
      ],
      image: `${S3}centralized-solution_banner-1.jpg`,
      links: [
        { title: "New Scenario Solutions", href: "/template-demo/trinasolar-energy-v1/en/new-solutions/" },
        { title: "Contact Our Team", href: "/template-demo/trinasolar-energy-v1/en/contact-us/" },
      ],
      metrics: [
        { value: "20+", label: "Overseas development hubs" },
        { value: "5 Stages", label: "One-stop EPCM lifecycle" },
        { value: "All-Scenario", label: "Extreme weather, agri, aqua & offshore" },
        { value: "24/7", label: "Smart O&M digital monitoring" },
      ],
    }),
    sections: [
      block({
        title: "Value Proposition and Advantages",
        text: [
          "Built on extensive global project development and EPCM experience, Trinasolar delivers utility-scale solutions engineered for safety and reliability, high-efficiency returns, extended system lifespan, and smart digital operations.",
          "Our global footprint spans over 20 overseas regional markets across Europe, APAC, Latin America, and MEA alongside 11 major domestic clean-energy provinces.",
        ],
        image: `${S3}en-centralized-solution_img_02.jpg`,
      }),
      block({
        title: "Complexity, Convergence, and Expertise in Large-Scale Development",
        mode: "slides",
        text: [
          "Six integrated pathways tailored for grid-scale energy transition and multi-energy clean bases.",
        ],
        items: [
          card(
            "Conventional Retrofitting",
            "Modernizing legacy thermal and industrial power infrastructure with high-efficiency PV generation.",
            `${S3}DJI_0016-33.jpg`,
          ),
          card(
            "Multi-Energy Complementarity",
            "Coordinating solar, wind, hydro, and energy storage to smooth intermittency and maximize grid stability.",
            `${S3}en-centralized-solution_bg.jpg`,
          ),
          card(
            "Incremental Power Distribution Networks",
            "Delivering high-reliability renewable generation directly into industrial parks and regional distribution grids.",
            `${S3}en-centralized-solution_img_01.jpg`,
          ),
          card(
            "Flexibility Retrofitting",
            "Enhancing dispatchability and peak-shaving capability through intelligent storage and tracking integration.",
            `${S3}en-centralized-solution_img_02.jpg`,
          ),
          card(
            "Generation-Grid-Load-Storage Integration",
            "End-to-end orchestration aligning renewable output with real-time load curves and BESS dispatch.",
            `${S3}centralized-solution-2_img_01.jpg`,
          ),
          card(
            "Large-Scale Clean Energy Bases",
            "Gigawatt-class desert, plateau, and coastal solar bases engineered for ultra-low LCOE.",
            `${S3}centralized-solution_banner-1.jpg`,
          ),
        ],
      }),
      block({
        title: "Focusing on One-Stop Smart Energy Solutions",
        text: [
          "Five standardized lifecycle stages ensure bankable execution from early site assessment through decades of commercial operation.",
        ],
        items: [
          card("01 · Development", "Site selection, resource assessment, grid interconnection, and permitting.", `${S3}en-centralized-solution_icon3-1.png`),
          card("02 · Financing", "Bankable engineering packages backed by Tier 1 financial recognition.", `${S3}en-centralized-solution_icon3-2.png`),
          card("03 · Design", "Integrated 210+N module, tracker, and BESS system co-optimization.", `${S3}en-centralized-solution_icon3-3.png`),
          card("04 · Construction", "Strict quality management and global supply-chain delivery discipline.", `${S3}en-centralized-solution_icon3-4.png`),
          card("05 · Operation & Maintenance", "Intelligent cloud diagnostics, predictive maintenance, and yield assurance.", `${S3}en-centralized-solution_icon3-5.png`),
        ],
      }),
      block({
        title: "Industry-Leading New Energy Power Operations Service Provider",
        text: [
          "Combining smart cloud analytics, automated inspection, and regional field engineering teams, Trinasolar maximizes plant availability and lifecycle IRR.",
        ],
        image: `${S3}en-centralized-solution_img_01.jpg`,
      }),
      block({
        title: "Extreme Weather and Terrain",
        text: [
          "Engineered with high-load dual-glass Vertex N modules and wind-tunnel validated TrinaTracker systems to withstand hailstorms, heavy snow loads, high wind gusts, and steep undulating terrain.",
        ],
        image: `${S3}centralized-solution-2_img_01.jpg`,
      }),
      block({
        title: "Agrivoltaics (with Storage) Scenario",
        text: [
          "Elevated racking geometries and optimized row spacing enable simultaneous clean power generation and high-value agriculture while reducing soil evaporation.",
        ],
        image: `${S3}centralized-solution-2_img_02.jpg`,
      }),
      block({
        title: "Aquavoltaics (with Storage) Scenario",
        text: [
          "Bifacial dual-glass modules capture reflected irradiance from water surfaces with enhanced anti-PID and anti-corrosion protection for fishery and reservoir deployments.",
        ],
        image: `${S3}centralized-solution-2_img_03.jpg`,
      }),
      block({
        title: "Offshore PV Scenarios",
        text: [
          "Salt-mist resistant marine-grade framing, floating and fixed offshore structures, and superior low-light performance unlock vast coastal solar potential.",
        ],
        image: `${S3}centralized-solution-2_img_04.jpg`,
      }),
      downloadBanner(`${EN_MOD}en-module-banner08-bg.jpg`),
    ],
  },

  // 2. Smart Energy Solutions — New Scenario Solutions
  "/template-demo/trinasolar-energy-v1/en/new-solutions/": {
    key: "new-solutions",
    title: "New Scenario Solutions",
    banner: block({
      title: "New Scenario Solutions",
      text: [
        "Extending solar and energy storage beyond traditional power plants into buildings, off-grid islands, zero-carbon parks, AI data centers, and green mobility.",
      ],
      image: `${S3}new-solutions.png`,
      links: [
        { title: "Explore BIPV", href: "/template-demo/trinasolar-energy-v1/en/introduction-bipv/" },
        { title: "Centralized Solutions", href: "/template-demo/trinasolar-energy-v1/en/centralized-solution/" },
      ],
    }),
    sections: [
      block({
        title: "Building Integrated Photovoltaics",
        text: [
          "Full integration of photovoltaics and modern architecture delivering low-carbon energy services across commercial complexes, roofs, carports, and facades.",
        ],
        image: `${S3}new-solutions-2_zhujian.jpg`,
        links: [{ title: "Learn More", href: "/template-demo/trinasolar-energy-v1/en/introduction-bipv/" }],
      }),
      block({
        title: "Off-Island Microgrids",
        text: [
          "Hybrid solar-storage-diesel architectures paired with intelligent dispatch systems provide high-reliability electricity and lower generation costs for remote islands and mines.",
        ],
        image: `${S3}new-solutions-2_lidao.jpg`,
      }),
      block({
        title: "Zero-Carbon Parks",
        text: [
          "Integrated wind-PV-storage-charging infrastructure coupled with digital energy-carbon management platforms enables measurable decarbonization and carbon trading value.",
        ],
        image: `${S3}new-solutions-2_0c.jpg`,
      }),
      block({
        title: "Green Computing Power",
        text: [
          "Direct PV-storage power supply with modular deployment tailored for hyperscale and AI computing data centers, boosting renewable energy share to 80%+.",
        ],
        image: `${S3}new-solutions-2_suanli.jpg`,
      }),
      block({
        title: "Green Transportation",
        text: [
          "PV-storage-charging microgrids combining dynamic electricity pricing and V2G capabilities power 24/7 operation of electric fleets, highways, and logistics hubs.",
        ],
        image: `${S3}new-solutions-2_tra.jpg`,
      }),
      block({
        title: "Related Products",
        mode: "slides",
        text: [
          "Purpose-built modules and architectural solar products engineered for emerging distributed scenarios.",
        ],
        items: [
          card(
            "Vertex N 635W Bifacial Dual Glass (TSM-NEG19RC.20)",
            "High-efficiency N-type i-TOPCon module ideal for C&I rooftops and zero-carbon industrial parks.",
            `${S3}new-solutions-2-p2.png`,
            [{ title: "View Series", href: "/template-demo/trinasolar-energy-v1/en/vertex-n-series/" }],
          ),
          card(
            "Solar Tiles",
            "Architectural PV roof tiles blending weatherproof durability with refined aesthetic integration.",
            `${S3}product_photovoltaic-tile-products-v2.png`,
            [{ title: "Explore BIPV", href: "/template-demo/trinasolar-energy-v1/en/introduction-bipv/" }],
          ),
          card(
            "Colored Dual Glass Module",
            "Customizable color coatings engineered for architectural facades without compromising safety.",
            `${S3}colored_dual_glass-img_01.png`,
            [{ title: "Explore BIPV", href: "/template-demo/trinasolar-energy-v1/en/introduction-bipv/" }],
          ),
          card(
            "Colored Photovoltaic Glass",
            "Translucent and opaque architectural PV glass solutions for curtain walls and skylights.",
            `${S3}product_colored-photoelectric-glass.png`,
            [{ title: "Explore BIPV", href: "/template-demo/trinasolar-energy-v1/en/introduction-bipv/" }],
          ),
        ],
      }),
      downloadBanner(`${EN_MOD}en-module-banner08-bg.jpg`),
    ],
  },

  // 3. PV Module — BIPV
  "/template-demo/trinasolar-energy-v1/en/introduction-bipv/": {
    key: "introduction-bipv",
    title: "BIPV · Scenario Integrated Photovoltaics",
    banner: block({
      title: "A Product Solution Provider for Scenario Integrated Photovoltaics",
      text: [
        "Trinasolar Evergreen (Shanghai) PV Tech. Co., Ltd. delivers architectural solar roofs, facades, and carports that unite clean energy generation with landmark design.",
      ],
      image: `${S3}introduce_bipv-banner_v3.jpg`,
      links: [
        { title: "New Scenario Solutions", href: "/template-demo/trinasolar-energy-v1/en/new-solutions/" },
        { title: "Contact Us", href: "/template-demo/trinasolar-energy-v1/en/contact-us/" },
      ],
    }),
    sections: [
      block({
        title: "Trinasolar Evergreen",
        text: [
          "Dedicated to scenario-integrated photovoltaics, Trinasolar Evergreen provides zero-carbon scenario design and consulting, integrated PV product solutions, and specialized system engineering for green buildings.",
        ],
        items: [
          card("Zero-Carbon Scenario Consulting", "Architectural aesthetics, irradiance modeling, and carbon-neutrality planning.", `${S3}introduce-bipv_intr_icon_01.png`),
          card("Integrated PV Product Solutions", "Certified solar tiles, colored dual-glass modules, and structural PV facades.", `${S3}introduce-bipv_intr_icon_02.png`),
          card("Specialized System Solutions", "Waterproof, wind-resistant, and fire-safe mounting systems for urban infrastructure.", `${S3}introduce-bipv_intr_icon_03.png`),
        ],
      }),
      block({
        title: "Scenario Integrated Photovoltaics Product",
        mode: "slides",
        text: [
          "Architectural-grade BIPV product portfolio tailored for roofs, facades, and solar carports.",
        ],
        items: [
          card("Solar Carport", "Waterproof structural solar canopies combining EV charging and clean power generation.", `${S3}introduce-bipv_esg_management_04.jpg`),
          card("Solar Facade", "Aesthetic colored PV curtain walls transforming commercial exteriors into power generators.", `${S3}introduce-bipv_esg_management_05.jpg`),
          card("TEG Architectural Roofs", "Integrated solar roof tiles designed for civic landmarks, venues, and campuses.", `${S3}introduce-bipv_esg_management_03.jpg`),
        ],
      }),
      block({
        title: "Success Stories · BIPV Project References",
        mode: "slides",
        text: [
          "Landmark BIPV installations demonstrating seamless integration of solar power and contemporary architecture.",
        ],
        items: [
          card("Garden EXPO Project, Wenzhou, China", "PV roof featuring TEG solar tiles · Installed capacity: 790.02 kWp.", `${S3}case2026081711-20260818024448360278.jpg`),
          card("City Guestroom Project, Shanghai, China", "PV roof featuring TEG solar tiles · Installed capacity: 1.31 MWp.", `${S3}globalcase-shanghai_v1.jpg`),
          card("Power Service Center Project, Huicheng, China", "Integrated TEG solar tile roof · Installed capacity: 31.50 kWp.", `${S3}case2026081712-20260818025104322783.jpg`),
          card("Zero-Carbon Civic Pavilion", "Architectural colored PV glass and rooftop BESS integration.", `${S3}case2026081713-20260818032322273068.jpg`),
        ],
      }),
      downloadBanner(`${S3}en_download_teg-banner.jpg`),
    ],
  },

  // 4. TrinaTracker Overview
  "/template-demo/trinasolar-energy-v1/en/trinatracker/": {
    key: "trinatracker",
    title: "TrinaTracker · Smart Tracking Solutions",
    banner: block({
      title: "TrinaTracker",
      text: [
        "20+ years of solar tracking heritage backed by dual R&D and engineering centers in Europe and Asia — delivering higher yield, lower LCOE, and bankable reliability.",
      ],
      image: `${S3}bracket-introduction-video-thumbnail.png`,
      links: [
        { title: "Explore Vanguard-1P", href: "/template-demo/trinasolar-energy-v1/en/vanguard1p/" },
        { title: "Explore Vanguard-2P", href: "/template-demo/trinasolar-energy-v1/en/vanguard2p/" },
        { title: "Smart Control System", href: "/template-demo/trinasolar-energy-v1/en/smart-control-system/" },
      ],
      metrics: [
        { value: "20+ Years", label: "Tracking engineering heritage" },
        { value: "No. 2", label: "Wood Mackenzie global tracker ranking" },
        { value: "Up to 8%", label: "Energy yield gain with SuperTrack" },
        { value: "2 Centers", label: "R&D hubs in Europe & Asia" },
      ],
    }),
    sections: [
      block({
        title: "Smart Tracking Solutions",
        text: [
          "Complete portfolio spanning 1P and 2P single-axis trackers, fixed-tilt structures, intelligent control software, and robotic O&M.",
        ],
        items: [
          card(
            "Vanguard-1P",
            "Modular single-axis tracker platform with Single, Dual, and Multi-Drive configurations for standard to extreme wind sites.",
            `${S3}5-1.jpg`,
            [{ title: "Learn More", href: "/template-demo/trinasolar-energy-v1/en/vanguard1p/" }],
          ),
          card(
            "Vanguard-2P",
            "Two-in-portrait tracker featuring multi-motor drive, patented spherical bearings, and fewer foundation piles.",
            `${S3}5-2.jpg`,
            [{ title: "Learn More", href: "/template-demo/trinasolar-energy-v1/en/vanguard2p/" }],
          ),
          card(
            "Smart Control System",
            "Smart Controller, Trina Smart Cloud platform, and SuperTrack algorithm boosting plant yield by up to 8%.",
            `${S3}zhijiayingwen-en.jpg`,
            [{ title: "Learn More", href: "/template-demo/trinasolar-energy-v1/en/smart-control-system/" }],
          ),
          card(
            "FixOrigin",
            "High-durability fixed-tilt mounting system supporting 710W+ modules with Fast Fix Clamp for 38% faster installation.",
            `${S3}infinite-00-fixorigin-generico-back-20260422014024573600.jpg`,
            [{ title: "Learn More", href: "/template-demo/trinasolar-energy-v1/en/fixorigin/" }],
          ),
          card(
            "TrinaBot",
            "Aurora autonomous PV cleaning robots (1P/2P) and Buildex AI-guided installation robots for automated utility O&M.",
            `${S3}infinito-con-robots-2560x1440-20260824102448588605.jpg`,
            [{ title: "Learn More", href: "/template-demo/trinasolar-energy-v1/en/bracket-smart-control/" }],
          ),
        ],
      }),
      block({
        title: "Product Certifications & Global Recognition",
        mode: "slides",
        text: [
          "Validated by leading wind-tunnel laboratories and independent engineering institutions worldwide.",
        ],
        items: [
          card("sbp sonne", "Structural and aeroelastic engineering validation.", `${S3}bracket-introduction_p1.jpg`),
          card("RWDI Wind Tunnel Testing", "Comprehensive dynamic wind-load validation.", `${S3}bracket-introduction_p2.jpg`),
          card("CPP Wind Tunnel Testing", "Aerodynamic stability verification under extreme gusts.", `${S3}bracket-introduction_p3.png`),
          card("SMM Global Tracker Tier 1", "Recognized Tier 1 global solar tracker manufacturer.", `${S3}bracket-introduction_p4.png`),
          card("Bureau Veritas Carbon Footprint", "Verified low-carbon lifecycle manufacturing.", `${S3}bracket-introduction_p5.png`),
          card("DNV Bankability", "Independent technical bankability assessment.", `${S3}bracket-introduction_p6.png`),
          card("SGS Certification", "Quality and mechanical reliability compliance.", `${S3}bracket-introduction_p7.jpg`),
          card("IEC Standards", "Full compliance with international PV tracker standards.", `${S3}bracket-introduction_p9.jpg`),
          card("TÜV SÜD", "Certified structural safety and durability.", `${S3}bracket-introduction_p10.jpg`),
        ],
      }),
      block({
        title: "Continuous Innovation Development",
        text: [
          "As the only tracker provider with dedicated R&D and engineering centers in both Europe (Spain) and Asia (China), TrinaTracker conducts rigorous RWDI and CPP wind-tunnel testing to ensure decades of structural reliability across complex terrains.",
        ],
        image: `${S3}bracket-introduction_swiper_bg.webp`,
      }),
      block({
        title: "Success Stories · Global Tracker References",
        mode: "slides",
        text: [
          "Proven field performance across gigawatts of utility-scale solar plants worldwide.",
        ],
        items: [
          card(
            "Spain · Huelva 520MW Solar Plant",
            "Utility-scale installation equipped with Vanguard-1P trackers optimized for Iberian irradiance and terrain.",
            `${S3}vanguard-1p-dual-drive-clouds-20260730081633126232.jpg`,
          ),
          card(
            "Brazil · Santa Luzia 11.32MW Project",
            "Paraíba deployment combining Vanguard-1P with TrinaTracker Intelligent Control System for higher yield.",
            `${S3}vanguard-2p-clouds-20260730081636543519.jpg`,
          ),
        ],
      }),
      downloadBanner(`${S3}download_bracket-banner.jpg`),
    ],
  },

  // 5. TrinaTracker — Vanguard-1P
  "/template-demo/trinasolar-energy-v1/en/vanguard1p/": {
    key: "vanguard1p",
    title: "Vanguard 1P-Platform",
    banner: block({
      title: "Vanguard 1P-Platform",
      text: [
        "Vanguard 1P · Vanguard 1P-Dual Drive · Vanguard 1P-Multi Drive — One unified modular platform engineered for proven utility performance.",
      ],
      image: `${S3}oneplatform-multipleconfigurations-provenperformance-20260601025413222320.jpg`,
      links: [
        { title: "Back to TrinaTracker", href: "/template-demo/trinasolar-energy-v1/en/trinatracker/" },
        { title: "Smart Control System", href: "/template-demo/trinasolar-energy-v1/en/smart-control-system/" },
      ],
    }),
    sections: [
      block({
        title: "One Platform. Multiple Configurations. Proven Performance.",
        text: [
          "The Vanguard 1P-Platform unifies mechanical architecture across single, dual, and multi-drive systems — simplifying spare parts, accelerating EPC installation, and ensuring full compatibility with 700W+ ultra-high-power modules.",
        ],
        image: `${S3}vanguard1p-platform011-20260806070025117430.jpg`,
      }),
      block({
        title: "Flexible Solutions for Standard and High-Wind Applications",
        text: [
          "Vanguard 1P Single Drive and Dual Drive configurations deliver superior torsional rigidity and streamlined assembly for standard utility sites and elevated wind zones.",
        ],
        image: `${S3}vanguard1p-platform02-20260612013636027438.jpg`,
      }),
      block({
        title: "Advanced Innovation for Extreme Wind and Large-Scale PV Plants",
        text: [
          "Vanguard 1P Multi-Drive introduces synchronized multi-point actuation to eliminate galloping instability, raise critical wind speeds, and protect gigawatt-scale plants in extreme climates.",
        ],
        image: `${S3}vanguard1p-platform021-20260818035945792491.jpg`,
      }),
      block({
        title: "Vanguard 1P Configurations",
        text: ["Choose the drive architecture matched to your site wind load and terrain profile."],
        items: [
          card("Vanguard 1P · Single Drive", "Cost-optimized single-axis architecture for standard wind regions.", `${S3}vanguard1p-platform011-20260806070025117430.jpg`, [{ title: "Request Specs", href: "/template-demo/trinasolar-energy-v1/en/contact-us/" }]),
          card("Vanguard 1P · Dual Drive", "Enhanced stability and higher stow wind thresholds for demanding sites.", `${S3}vanguard1p-platform02-20260612013636027438.jpg`, [{ title: "Request Specs", href: "/template-demo/trinasolar-energy-v1/en/contact-us/" }]),
          card("Vanguard 1P · Multi Drive", "Maximum aeroelastic rigidity engineered for extreme wind corridors.", `${S3}vanguard1p-platform021-20260818035945792491.jpg`, [{ title: "Request Specs", href: "/template-demo/trinasolar-energy-v1/en/contact-us/" }]),
        ],
      }),
      downloadBanner(`${S3}download-bracket-banner-en-20260818055801940876.jpg`),
    ],
  },

  // 6. TrinaTracker — Vanguard-2P
  "/template-demo/trinasolar-energy-v1/en/vanguard2p/": {
    key: "vanguard2p",
    title: "Vanguard-2P",
    banner: block({
      title: "Vanguard-2P",
      text: [
        "Higher Energy Yield · Installation Efficiency · Lower BOS Costs — Two-in-portrait single-axis tracker designed for 700W+ ultra-high-power modules.",
      ],
      image: `${S3}infinite-00-vanguard-2p-generico-tracker-extendido-20260721085834485531.jpg`,
      links: [
        { title: "Download Datasheet", href: `${S3}Vanguard-2P.pdf` },
        { title: "Explore Vanguard-1P", href: "/template-demo/trinasolar-energy-v1/en/vanguard1p/" },
      ],
      metrics: [
        { value: "700W+", label: "Compatible N/P-type modules" },
        { value: "Up to 8%", label: "SuperTrack yield boost" },
        { value: "30%", label: "Spherical bearing self-alignment" },
        { value: "Fewer Piles", label: "Reduced foundation & BOS cost" },
      ],
    }),
    sections: [
      block({
        title: "Core Advantages",
        mode: "slides",
        text: ["Engineered to maximize energy density while lowering civil works and foundation expenses."],
        items: [
          card("Compatible with Ultra-High Power Modules", "Full mechanical compatibility with N-type and P-type 700W+ large-format modules.", `${S3}infinite-00-vanguard-2p-generico-tracker-extendido-20260721085834485531.jpg`),
          card("Multi-Motor Drive", "Synchronized multi-motor actuation enhances structural damping and wind stability.", `${S3}img-bracket-details-2p-section3.jpg`),
          card("SuperTrack Smart Tracking Algorithm", "AI-driven backtracking and diffuse-light optimization boost annual energy yield by up to 8%.", `${S3}smartcontrolsystem-sky3-20260730081115907315.jpg`),
          card("Fewer Piles & Lower BOS", "Two-in-portrait layout reduces pile count per megawatt, cutting trenching and installation costs.", `${S3}img-bracket-details-2p-section4.jpg`),
        ],
      }),
      block({
        title: "Multiple Protections for Enhanced System Stability",
        text: [
          "Patented spherical bearings provide up to 30% angular self-adjustment, automatically releasing structural stress caused by uneven ground settlement and complex slopes.",
        ],
        image: `${S3}img-bracket-details-2p-section3.jpg`,
      }),
      block({
        title: "Patented Spherical Bearing Design",
        text: [
          "Maintenance-free, corrosion-resistant spherical bearing assemblies ensure smooth torque-tube rotation and rapid on-site alignment throughout a 25+ year operational life.",
        ],
        image: `${S3}img-bracket-details-2p-section4.jpg`,
      }),
      downloadBanner(`${S3}download_bracket-banner.jpg`),
    ],
  },

  // 7. TrinaTracker — FixOrigin
  "/template-demo/trinasolar-energy-v1/en/fixorigin/": {
    key: "fixorigin",
    title: "FixOrigin",
    banner: block({
      title: "FixOrigin",
      text: [
        "Fixed Tilt System · Up to 710W Solar Modules · Extreme Weather Resistant — High-efficiency fixed racking engineered for rapid deployment and lower CAPEX.",
      ],
      image: `${S3}infinite-00-fixorigin-generico-back-20260422014024573600.jpg`,
      links: [
        { title: "Download Datasheet", href: `${S3}TrinaTracker_FixOrigin_DataSheet.pdf` },
        { title: "Contact Sales", href: "/template-demo/trinasolar-energy-v1/en/contact-us/" },
      ],
      metrics: [
        { value: "710W+", label: "Module compatibility" },
        { value: "-38%", label: "Module installation labor" },
        { value: "-7.7%", label: "Overall installation cost" },
        { value: "600 hrs", label: "ISO 9227 salt-spray rating" },
      ],
    }),
    sections: [
      block({
        title: "FixOrigin: Fixed Solar, Maximum Performance",
        text: [
          "Purpose-built for bifacial and ultra-high-power 710W+ modules across steep terrains, coastal zones, and harsh weather regions where structural simplicity and corrosion durability matter most.",
        ],
        image: `${S3}fixorigin-terreno-20260422014005588148.jpg`,
      }),
      block({
        title: "Multiple Configurations to Fit Your Solar Project",
        text: [
          "Supports single-pile and dual-pile multi-row layouts with HDG, pre-galvanised, and ZM coatings tested up to 600 hours under ISO 9227 salt-spray standards. Compatible with driven piles, micropiles, and concrete foundations.",
        ],
        image: `${S3}fixorigin-panel-sky-20260422014018605226.jpg`,
      }),
      block({
        title: "Faster Installation, Lower CAPEX",
        text: [
          "The spring-loaded Fast Fix Clamp secures modules in seconds, cutting overall installation cost by 7.7%, reducing module installation labor by 38%, and saving up to 30 hours per MW (38.7% faster assembly).",
          "Y1 Bracket allows drill-free, weld-free east-west tilt adjustment using only two standardized bolt types across the entire structure.",
        ],
        image: `${S3}infinite-00-fixorigin-generico-back-20260422014024573600.jpg`,
      }),
      downloadBanner(`${S3}download_bracket-banner.jpg`),
    ],
  },

  // 8. TrinaTracker — Smart Control System
  "/template-demo/trinasolar-energy-v1/en/smart-control-system/": {
    key: "smart-control-system",
    title: "Smart Control System",
    banner: block({
      title: "Smart Control System",
      text: [
        "Smart Controller · Trina Smart Cloud Monitoring Platform · Smart Tracking Algorithm — Intelligent software and hardware raising energy yield by up to 8%.",
      ],
      image: `${S3}infinite-04-smart-control-system-generico-2560x1440-20260730080619906953.jpg`,
      links: [
        { title: "Download Brochure", href: `${S3}TrinaTracker-Smart-Control-System.pdf` },
        { title: "Explore TrinaBot", href: "/template-demo/trinasolar-energy-v1/en/bracket-smart-control/" },
      ],
    }),
    sections: [
      block({
        title: "Smart Controller",
        text: [
          "Features mobile commissioning app support for rapid site setup, synchronized multi-drive power transmission, high output capacity, and rugged environmental protection for utility-scale solar arrays.",
        ],
        image: `${S3}smartcontrolsystem-sky1-20260730080617324435.jpg`,
      }),
      block({
        title: "Trina Smart Cloud Monitoring Platform",
        text: [
          "Centralized cloud visualization, real-time fault diagnostics, weather-triggered stow automation, and predictive O&M workflows that maximize generation uptime and reduce LCOE.",
        ],
        image: `${S3}smartcontrolsystem-sky2-20260730081114004356.jpg`,
      }),
      block({
        title: "Smart Tracking Algorithm (SuperTrack)",
        text: [
          "SuperTrack combines 3D terrain-aware smart backtracking with real-time diffuse-irradiance optimization, boosting annual energy yield by up to 8% compared with conventional astronomical tracking.",
        ],
        image: `${S3}smartcontrolsystem-sky3-20260730081115907315.jpg`,
      }),
      block({
        title: "Compatible Tracker Products",
        mode: "slides",
        items: [
          card("Vanguard-1P", "Modular 1P single-axis tracker platform.", `${S3}vanguard-1p-dual-drive-clouds-20260730081633126232.jpg`, [{ title: "Learn More", href: "/template-demo/trinasolar-energy-v1/en/vanguard1p/" }]),
          card("Vanguard-2P", "High-density 2P tracker with multi-motor drive.", `${S3}vanguard-2p-clouds-20260730081636543519.jpg`, [{ title: "Learn More", href: "/template-demo/trinasolar-energy-v1/en/vanguard2p/" }]),
        ],
      }),
      downloadBanner(`${S3}smart-control-system-download-20260730081628825948.jpg`),
    ],
  },

  // 9. TrinaTracker — TrinaBot
  "/template-demo/trinasolar-energy-v1/en/bracket-smart-control/": {
    key: "trinabot",
    title: "TrinaBot · Smart PV Robotics",
    banner: block({
      title: "TrinaBot",
      text: [
        "Aurora PV Cleaning Robot (1P & 2P) and Buildex PV Installation Robot — Autonomous field robotics accelerating construction and sustaining peak module cleanliness.",
      ],
      image: `${S3}infinito-con-robots-2560x1440-20260824102448588605.jpg`,
      links: [
        { title: "Download Brochure", href: "/template-demo/trinasolar-energy-v1/en/download/" },
        { title: "Back to TrinaTracker", href: "/template-demo/trinasolar-energy-v1/en/trinatracker/" },
      ],
      metrics: [
        { value: "60+ pcs/hr", label: "Buildex installation speed (2× manual)" },
        { value: "15 min", label: "Plant-wide OTA firmware update" },
        { value: "IP65", label: "All-weather ingress protection" },
        { value: "17°", label: "Industry-leading upper-platform leveling" },
      ],
    }),
    sections: [
      block({
        title: "\"Aurora\" PV Cleaning Robot - 1P",
        text: [
          "Engineered for 1P tracker rows with 50 mm height tolerance and 50 mm longitudinal deviation compensation. Self-powered by an integrated micro-PV module with self-cleaning brushes, IP65 weatherproofing, active wind-stow protection, and 15-minute plant-wide OTA updates.",
        ],
        image: `${S3}tracker-trinabot01-20260825033907123225.jpg`,
      }),
      block({
        title: "\"Aurora\" PV Cleaning Robot - 2P",
        text: [
          "Purpose-built for 2P arrays with 50 mm height and longitudinal alignment tolerance, modular maintenance design, autonomous weather-aware cleaning schedules, and 15-minute differential OTA fleet upgrades.",
        ],
        image: `${S3}tracker-trinabot02-20260825033904912338.jpg`,
      }),
      block({
        title: "\"Buildex\" PV Installation Robot",
        text: [
          "Combines 3D industrial cameras with AI visual guidance to install over 60 modules per hour — double traditional manual speed. Features industry-leading 17° upper-platform leveling, integrated fork-and-flip handling for horizontal or vertical pallets, LiDAR + AI obstacle avoidance, and dual-circuit fail-safe vacuum grippers.",
        ],
        image: `${S3}tracker-trinabot03-20260825033902690537.jpg`,
      }),
      block({
        title: "Compatible Tracker Platforms",
        mode: "slides",
        items: [
          card("Vanguard-1P", "Seamless mechanical rail integration for Aurora 1P.", `${S3}vanguard-1p-dual-drive-clouds-20260730081633126232.jpg`, [{ title: "Learn More", href: "/template-demo/trinasolar-energy-v1/en/vanguard1p/" }]),
          card("Vanguard-2P", "Engineered compatibility for Aurora 2P fleets.", `${S3}vanguard-2p-clouds-20260730081636543519.jpg`, [{ title: "Learn More", href: "/template-demo/trinasolar-energy-v1/en/vanguard2p/" }]),
        ],
      }),
      downloadBanner(`${S3}download-bracket-banner-en-20260818055801940876.jpg`),
    ],
  },

  // 10. Trina Storage — Elementa Series
  "/template-demo/trinasolar-energy-v1/en/elementa-series/": {
    key: "elementa-series",
    title: "Trina Storage Elementa Series",
    banner: block({
      title: "Advanced, Flexible, High-Efficiency ESS",
      text: [
        "Vertically integrated cell-to-grid battery energy storage platforms engineered for utility-scale power grids, renewable integration, and commercial resilience.",
      ],
      image: `${S3}img-network-side-section1.jpg`,
      links: [
        { title: "Explore Elementa 3", href: "/template-demo/trinasolar-energy-v1/en/elementa3/" },
        { title: "Explore Elementa 2 Pro", href: "/template-demo/trinasolar-energy-v1/en/elementa-2-pro-platform/" },
      ],
    }),
    sections: [
      block({
        title: "Product Series",
        mode: "slides",
        text: [
          "Scalable LFP battery energy storage systems from proprietary cells to turnkey grid-scale containers.",
        ],
        items: [
          card("Elementa 3", "Next-generation high-density grid-scale BESS platform for lower LCOS.", `${S3}en-elementa-3-02-20251216021722383412.webp`, [{ title: "Learn More", href: "/template-demo/trinasolar-energy-v1/en/elementa3/" }]),
          card("Elementa 2 Pro", "5MWh liquid-cooled container engineered for high safety and rapid deployment.", `${S3}elementa-2-pro-s4-20260108033852740503.png`, [{ title: "Learn More", href: "/template-demo/trinasolar-energy-v1/en/elementa-2-pro-platform/" }]),
          card("Elementa 2", "Proven modular 20-foot utility BESS delivering long cycle life and thermal uniformity.", `${S3}img-elementa-2-section2-2-1.png`, [{ title: "Learn More", href: "/template-demo/trinasolar-energy-v1/en/trinastorage/" }]),
          card("Trina Storage Cell", "In-house 314Ah+ LFP cells with full production traceability and ultra-low degradation.", `${S3}img-elementa-2-section6-3V2.png`, [{ title: "Learn More", href: "/template-demo/trinasolar-energy-v1/en/trinastorage/" }]),
        ],
      }),
      block({
        title: "Secured Supply Chain",
        text: [
          "Vertical integration from lithium-iron-phosphate cells and pack assembly to BMS, thermal management, and PCS integration guarantees bankable quality and reliable global delivery.",
        ],
        image: `${S3}img-network-side-section5-1.jpg`,
      }),
      block({
        title: "Smart Manufacturing",
        text: [
          "Every cell maintains full digital traceability across its production lifecycle through smart-oriented lean manufacturing and automated quality inspection.",
        ],
        image: `${S3}img-network-side-section5-3.jpg`,
      }),
      block({
        title: "Cell-to-Grid System Architecture",
        text: [
          "Pre-engineered AC/DC blocks simplify site civil works, accelerate grid commissioning, and optimize round-trip efficiency across diverse utility applications.",
        ],
        image: `${S3}img-network-side-section-solution-4.png`,
      }),
      block({
        title: "Success Stories · Storage Project References",
        mode: "slides",
        text: ["Global BESS deployments delivering grid stability across Asia, Europe, and North America."],
        items: [
          card("Qinnan Solar+Storage Power Station Project", "IP54/C5 protection with cabinet temperature differential maintained within 3°C.", `${S3}qinnan.jpg`),
          card("Tiln Farm Energy Storage Project (UK)", "Utility-scale grid-balancing BESS supporting renewable integration in the United Kingdom.", `${S3}Tiln-Farm.jpg`),
          card("Berkeley Energy Storage Power Station (UK)", "High-availability Elementa deployment delivering frequency response services.", `${S3}uk_2.jpg`),
          card("Haixi Crook Shared Energy Storage Station", "15 sets of Elementa systems providing shared grid-scale renewable storage.", `${S3}Haixi-Crook-Shared-Energy-Storage-Station-Project-.jpg`),
          card("4 Energy Storage Stations in Massachusetts (NA)", "Multi-site North American BESS deployment supporting peak demand reduction.", `${S3}4-Energy-Storage-Stations-in-Massachusetts-NA.jpg`),
        ],
      }),
      downloadBanner(`${S3}download_energy-banner.jpg`),
    ],
  },

  // 11. About Trinasolar — Investors
  "/template-demo/trinasolar-energy-v1/en/investor/": {
    key: "investor",
    title: "Investor Relations",
    banner: block({
      title: "Investor Relations",
      text: [
        "Trina Solar Co., Ltd. · China STAR Market Listed Company (Stock Code: 688599.SH) — Transparent governance, financial disclosures, and long-term shareholder value.",
      ],
      image: `${S3}touzibanner.jpg`,
      links: [
        { title: "Corporate Governance", href: "/template-demo/trinasolar-energy-v1/en/governance/" },
        { title: "ESG Reports & Policies", href: "/template-demo/trinasolar-energy-v1/en/download/?v=Reports" },
      ],
      metrics: [
        { value: "688599.SH", label: "Shanghai STAR Market Ticker" },
        { value: "1997", label: "Year Founded" },
        { value: "352GW+", label: "Cumulative module shipments" },
        { value: "180+", label: "Countries & regions served" },
      ],
    }),
    sections: [
      block({
        title: "Financial & Corporate Disclosures",
        text: [
          "Trinasolar upholds high standards of corporate governance and timely capital-market disclosure for global institutional and individual investors.",
        ],
        items: [
          card(
            "Periodic Reports & Annual Filings",
            "Access audited annual reports, semi-annual results, and quarterly operational updates.",
            `${S3}touzibanner.jpg`,
            [{ title: "Browse Reports", href: "/template-demo/trinasolar-energy-v1/en/download/?v=Reports" }],
          ),
          card(
            "Corporate Governance Framework",
            "Board structure, audit committees, risk management, and compliance policies.",
            `${S3}esg-news-banner-v2-0912-20250915061043073734.jpg`,
            [{ title: "View Governance", href: "/template-demo/trinasolar-energy-v1/en/governance/" }],
          ),
          card(
            "Sustainability & ESG Performance",
            "EcoVadis Silver Medal (77/100), S&P Global Tier 1, and BNEF 100% Bankability.",
            `${S3}FPO-1.jpg`,
            [{ title: "View Sustainability", href: "/template-demo/trinasolar-energy-v1/en/development/" }],
          ),
        ],
      }),
      block({
        title: "Investor Contact & Official STAR Market Portal",
        text: [
          "For official real-time stock quotes, regulatory filings, and shareholder announcements, please visit the Shanghai Stock Exchange (SSE) STAR Market disclosure portal or contact our Investor Relations office.",
        ],
        links: [
          { title: "SSE Official Portal", href: "https://www.sse.com.cn/" },
          { title: "Contact Investor Relations", href: "/template-demo/trinasolar-energy-v1/en/contact-us/" },
        ],
      }),
    ],
  },

  // 12. Sustainability — ESG News
  "/template-demo/trinasolar-energy-v1/en/esg-news/": {
    key: "esg-news",
    title: "ESG News",
    banner: block({
      title: "ESG News",
      text: ["Welcome to read the latest sustainability, bankability, and ESG recognitions of Trinasolar."],
      image: `${S3}esg-news-banner-v2-0912-20250915061043073734.jpg`,
      links: [
        { title: "Sustainability Overview", href: "/template-demo/trinasolar-energy-v1/en/development/" },
        { title: "ESG Reports", href: "/template-demo/trinasolar-energy-v1/en/download/?v=Reports" },
      ],
    }),
    sections: [],
  },
};

export const esgNewsArticles: Article[] = [
  {
    path: "/template-demo/trinasolar-energy-v1/en/esg-news/country-by-country-report-2026/",
    title: "Trina Solar Group Publishes Public Country-by-Country Report in Compliance with EU and Spanish Regulations",
    image: `${S3}FPO-1.jpg`,
    date: "November 9, 2026",
    text: "Demonstrating tax transparency and global governance compliance across European operations.",
    category: "Governance",
    kind: "esg-news",
    href: "https://www.trinasolar.com/en-glb/esg-news/",
    body: [
      "Trina Solar Group has published its Public Country-by-Country Report in full alignment with European Union and Spanish transparency directives, reinforcing its commitment to responsible corporate governance.",
      "The disclosure reflects Trinasolar's ongoing investment in transparent international operations, compliant supply chains, and stakeholder accountability across more than 180 countries and regions.",
    ],
  },
  {
    path: "/template-demo/trinasolar-energy-v1/en/esg-news/trina-storage-bnef-tier-1-12th-time/",
    title: "Trina Storage Recognized on BloombergNEF Energy Storage Tier 1 List for the 12th Consecutive Time",
    image: `${S3}2026110501a-20261105021034542063.jpg`,
    date: "November 5, 2026",
    text: "Consistent financial bankability and global BESS project delivery earn Trina Storage its 12th consecutive Tier 1 recognition.",
    category: "Storage",
    kind: "esg-news",
    href: "https://www.trinasolar.com/en-glb/esg-news/",
    body: [
      "Trina Storage has once again been named to the BloombergNEF Energy Storage Tier 1 list, marking 12 consecutive quarters of recognition for bankable global BESS manufacturing and integration.",
    ],
  },
  {
    path: "/template-demo/trinasolar-energy-v1/en/esg-news/ecovadis-2026-silver-medal/",
    title: "Trinasolar Awarded EcoVadis 2026 Silver Medal, Ranking in the Global Top 10%",
    image: `${S3}2026100908-20261009084843215404.jpg`,
    date: "September 21, 2026",
    text: "Achieving an overall score of 77/100 in its 12th consecutive year of EcoVadis sustainability evaluation.",
    category: "Environmental",
    kind: "esg-news",
    href: "https://www.trinasolar.com/en-glb/esg-news/",
    body: [
      "Trinasolar received the EcoVadis 2026 Silver Medal with a score of 77 out of 100, placing the company among the top 10% of evaluated global enterprises across environment, labor & human rights, ethics, and sustainable procurement.",
    ],
  },
  {
    path: "/template-demo/trinasolar-energy-v1/en/esg-news/sp-global-cleantech-2026/",
    title: "Trinasolar Named to S&P Global Cleantech Companies List 2026 with Dual Tier 1 Recognition",
    image: `${S3}2026081705a-20260817014608030501.jpg`,
    date: "August 4, 2026",
    text: "Recognized as a Tier 1 supplier across both PV modules and energy storage systems.",
    category: "Utility",
    kind: "esg-news",
    href: "https://www.trinasolar.com/en-glb/esg-news/",
    body: [
      "S&P Global included Trinasolar on its 2026 Cleantech Companies List, recognizing dual Tier 1 leadership in both solar PV modules and battery energy storage systems.",
    ],
  },
  {
    path: "/template-demo/trinasolar-energy-v1/en/esg-news/trina-storage-sp-global-tier-1-2026/",
    title: "Trina Storage Named S&P Global Tier 1 Energy Storage System Supplier 2026",
    image: `${S3}2026081706a-20260817015235191899.jpg`,
    date: "July 29, 2026",
    text: "Vertical cell-to-grid integration and strong global project pipeline earn Tier 1 BESS recognition.",
    category: "Storage",
    kind: "esg-news",
    href: "https://www.trinasolar.com/en-glb/esg-news/",
    body: [
      "Trina Storage earned S&P Global Tier 1 Energy Storage System Supplier recognition for 2026, reflecting its Elementa platform scalability and global service footprint.",
    ],
  },
  {
    path: "/template-demo/trinasolar-energy-v1/en/esg-news/wood-mackenzie-top-5-bess-2026/",
    title: "Trina Storage Ranked Among Wood Mackenzie Top 5 Global BESS Integrators with Grade A Status",
    image: `${S3}2026070101a-20260701091607718331.jpg`,
    date: "July 2, 2026",
    text: "Recognized for bankable integration quality, safety standards, and global deployment scale.",
    category: "Storage",
    kind: "esg-news",
    href: "https://www.trinasolar.com/en-glb/esg-news/",
    body: [
      "Wood Mackenzie ranked Trina Storage among the Top 5 global battery energy storage system integrators and awarded Grade A bankability status.",
    ],
  },
  {
    path: "/template-demo/trinasolar-energy-v1/en/esg-news/trinatracker-wood-mackenzie-no2-2026/",
    title: "TrinaTracker Retains No. 2 Spot in Wood Mackenzie's Global Comprehensive Tracker Ranking",
    image: `${S3}oneplatform-multipleconfigurations-provenperformance-20260601025413222320.jpg`,
    date: "June 15, 2026",
    text: "Strong ESG governance, bankability, and global engineering capabilities solidify TrinaTracker's No. 2 position.",
    category: "Utility",
    kind: "esg-news",
    href: "https://www.trinasolar.com/en-glb/esg-news/",
    body: [
      "TrinaTracker retained its No. 2 global ranking in Wood Mackenzie's comprehensive solar tracker evaluation, driven by dual-continent R&D, wind-tunnel engineering, and strong ESG scores.",
    ],
  },
  {
    path: "/template-demo/trinasolar-energy-v1/en/esg-news/trinatracker-idr-upm-vanguard-2p/",
    title: "TrinaTracker Expands Collaboration with IDR-UPM for Vanguard 2P Aerodynamic Analysis",
    image: `${S3}2026052200-20260522074317964911.jpg`,
    date: "May 19, 2026",
    text: "Advancing structural resilience and wind-tunnel research with Madrid's Polytechnic University.",
    category: "Utility",
    kind: "esg-news",
    href: "https://www.trinasolar.com/en-glb/esg-news/",
    body: [
      "TrinaTracker expanded its long-term research partnership with IDR-UPM to conduct next-generation aerodynamic testing for the Vanguard-2P tracker platform.",
    ],
  },
  {
    path: "/template-demo/trinasolar-energy-v1/en/esg-news/trinasolar-tops-bnef-bankability-8th-time/",
    title: "Trinasolar Tops BNEF Bankability Rating for the 8th Time with 100% Bankability Score",
    image: `${S3}202603203-20260320072126510834.jpg`,
    date: "March 9, 2026",
    text: "Achieving 100% bankability in BloombergNEF's global survey of banks, EPCs, and independent engineers.",
    category: "Governance",
    kind: "esg-news",
    href: "https://www.trinasolar.com/en-glb/esg-news/",
    body: [
      "Trinasolar achieved a 100% bankability score in BloombergNEF's annual PV Module and Inverter Bankability Survey for the 8th time, underscoring unmatched trust among global project financiers.",
    ],
  },
];

export const globalDownloads = [
  {
    title: "Vanguard-2P Smart Tracking System Datasheet",
    category: "TrinaTracker",
    kind: "Datasheet",
    year: "2026",
    href: `${S3}Vanguard-2P.pdf`,
  },
  {
    title: "TrinaTracker FixOrigin Fixed-Tilt System Datasheet",
    category: "TrinaTracker",
    kind: "Datasheet",
    year: "2026",
    href: `${S3}TrinaTracker_FixOrigin_DataSheet.pdf`,
  },
  {
    title: "TrinaTracker Smart Control System Brochure",
    category: "TrinaTracker",
    kind: "Brochure",
    year: "2026",
    href: `${S3}TrinaTracker-Smart-Control-System.pdf`,
  },
];
