import csv
import json
import re

keywords_en = {
    "Lithium": r"lithium",
    "Cobalt": r"cobalt",
    "Nickel": r"nickel",
    "Manganese": r"manganese",
    "Graphite": r"graphite",
    "Rare Earth": r"rare\s*earth|ndfeb|neodymium|praseodymium|dysprosium|terbium",
    "Copper": r"copper",
    "Aluminum": r"aluminum|bauxite",
    "Titanium": r"titanium",
    "Tungsten": r"tungsten",
    "Vanadium": r"vanadium",
    "Silicon": r"silicon",
    "Antimony": r"antimony",
    "Boron": r"boron",
    "Platinum Group": r"platinum|palladium|iridium|rhodium|ruthenium|osmium",
    "Other Critical": r"beryllium|fluorite|gallium|germanium|hafnium|indium|magnesium|niobium|tantalum|zirconium|scandium|bismuth|molybdenum"
}

mineral_zh = {
    "Lithium": "锂", "Cobalt": "钴", "Nickel": "镍", "Manganese": "锰", 
    "Graphite": "石墨", "Rare Earth": "稀土", "Copper": "铜", 
    "Aluminum": "铝/铝土矿", "Titanium": "钛", "Tungsten": "钨", 
    "Vanadium": "钒", "Silicon": "硅", "Antimony": "锑", "Boron": "硼",
    "Platinum Group": "铂族", "Other Critical": "其他战略金属"
}

# 1. VIP 公司白名单 (强制通过) — 附带默认矿物映射，即使文本没有关键词也能捕获
vip_mineral_map = {
    '6k additive': ['Titanium', 'Tungsten'],
    'amaero': ['Titanium', 'Tungsten'],
    'american battery technology': ['Lithium', 'Cobalt', 'Nickel'],
    'american rare earths': ['Rare Earth'],
    'anovion': ['Graphite'],
    'ares strategic mining': ['Boron'],
    'ascend elements': ['Lithium', 'Cobalt', 'Nickel'],
    'critical metals corp': ['Rare Earth'],
    'energysource minerals': ['Lithium'],
    'fireweed': ['Tungsten'],
    'fortune minerals': ['Cobalt', 'Copper'],
    'graphite one': ['Graphite'],
    'group14': ['Silicon'],
    'guardian metal': ['Tungsten'],
    'hypromag': ['Rare Earth'],
    'ioneer': ['Lithium', 'Boron'],
    'ivanhoe electric': ['Copper'],
    'lomiko': ['Graphite'],
    'lynas': ['Rare Earth'],
    'michigan potash': ['Other Critical'],
    'niocorp': ['Other Critical'],
    'novonix': ['Graphite'],
    'perpetua': ['Antimony'],
    'reelement': ['Rare Earth'],
    'redwood materials': ['Lithium', 'Cobalt', 'Nickel'],
    'serra verde': ['Rare Earth'],
    'sila nano': ['Silicon'],
    'syrah resources': ['Graphite'],
    'titan mining': ['Other Critical'],
    'ucore': ['Rare Earth'],
    'usa rare earth': ['Rare Earth'],
    'xian suntimes': ['Other Critical'],
    'chengdu innorev': ['Other Critical'],
    'shaanxi sintek': ['Other Critical'],
}
vip_companies = list(vip_mineral_map.keys())

# 2. NAICS / SIC 受控代码字典
valid_naics_prefixes = (
    '212', '213', '10',  # Mining
    '331', '33',         # Primary Metals
    '335', '36',         # Electrical/Battery/Graphite
    '336', '37',         # Auto parts / Aerospace (Downstream uses)
    '4235', '5051',      # Wholesale metals
    '334'                # Precision instruments / Sensors (added for China specific drill down)
)

country_coords = {
    "United States": [37.0902, -95.7129], "Mexico": [23.6345, -102.5528], "China": [35.8617, 104.1954],
    "Congo, Democratic Rep.": [-4.0383, 21.7587], "Brazil": [-14.235, -51.9253], "Canada": [56.1304, -106.3468],
    "Peru": [-9.19, -75.0152], "Australia": [-25.2744, 133.7751], "India": [20.5937, 78.9629],
    "Saudi Arabia": [23.8859, 45.0792], "South Africa": [-30.5595, 22.9375], "Germany": [51.1657, 10.4515],
    "France": [46.2276, 2.2137], "United Kingdom": [55.3781, -3.436], "Italy": [41.8719, 12.5674],
    "United Arab Emirates": [23.4241, 53.8478], "Korea, South": [35.9078, 127.7669], "Greece": [39.0742, 21.8243],
    "Malaysia": [4.2105, 101.9758], "Egypt": [26.8206, 30.8025], "El Salvador": [13.7942, -88.8965],
    "Mauritania": [21.0079, -10.9408], "Netherlands": [52.1326, 5.2913], "Multiple - Countries": [0, 0],
    "Chile": [-35.6751, -71.543], "Hong Kong": [22.3193, 114.1694]
}

# 3. Entity-level city coordinates grouped by Country to prevent cross-country mis-matching
entity_city_coords = {
    "China": {
        "yangzhou rietech": [32.3912, 119.4363, "扬州市, 江苏省"],
        "china national coal": [39.9042, 116.4074, "北京市"],
        "xian suntimes": [34.2633, 108.9487, "西安市, 陕西省"],
        "chengdu innorev": [30.5728, 104.0667, "成都市, 四川省"],
        "shaanxi sintek": [34.2633, 108.9487, "西安市, 陕西省"],
        "shenyang": [41.7967, 123.4294, "沈阳市, 辽宁省"],
        "nanjing": [32.0608, 118.7962, "南京市, 江苏省"],
        "chongqing": [29.5630, 106.5516, "重庆市"],
        "luoyang": [34.6197, 112.4540, "洛阳市, 河南省"],
    },
    "Mexico": {
        "aluminio texcoco": [19.5200, -98.8826, "Texcoco, Estado de México"],
        "aso alloy de mexico": [25.6866, -100.3161, "Monterrey, Nuevo León"],
        "compania minera autlan": [19.4326, -99.1332, "Ciudad de México"],
        "industrias unidas": [25.6866, -100.3161, "Monterrey, Nuevo León"],
        "industrias del hierro": [20.5888, -100.3899, "Querétaro"],
        "international metals de mexico": [31.6904, -106.4245, "Ciudad Juárez, Chihuahua"],
        "nacional de cobre": [19.4326, -99.1332, "Ciudad de México"],
        "omega solder mexico": [20.5888, -100.3899, "Querétaro"],
        "productos minerales del norte": [25.6866, -100.3161, "Monterrey, Nuevo León"],
        "air temp de mexico": [20.9674, -89.5926, "Mérida, Yucatán"],
        "etal": [19.4326, -99.1332, "Ciudad de México"],
        "metro net": [19.4326, -99.1332, "Ciudad de México"],
        "wesco distribution de mexico": [25.6866, -100.3161, "Monterrey, Nuevo León"],
        "pavimentaciones caminos": [19.4326, -99.1332, "Ciudad de México"],
        "distribuidor de maquinaria": [16.7531, -93.1297, "Tuxtla Gutiérrez, Chiapas"],
        "cambridge-lee": [19.4326, -99.1332, "Ciudad de México"],
        "maq holdings": [19.4326, -99.1332, "Ciudad de México"],
        "toluca": [19.2827, -99.6557, "Toluca, Estado de México"],
        "puebla": [19.0413, -98.2062, "Puebla"],
        "monterrey": [25.6866, -100.3161, "Monterrey, Nuevo León"],
        "guanajuato": [21.0190, -101.2574, "Guanajuato"],
    },
    "United States": {
        "rec silicon": [46.0038, -112.5347, "Butte, Montana"],
        "almex usa": [32.7767, -96.7970, "Dallas, Texas"],
        "amaero": [33.4484, -112.0740, "Phoenix, Arizona"],
        "houston": [29.7604, -95.3698, "Houston, Texas"],
        "san antonio": [29.4241, -98.4936, "San Antonio, Texas"],
        "miami": [25.7617, -80.1918, "Miami, Florida"],
        "irvine": [33.6846, -117.8265, "Irvine, California"],
        "austin": [30.2672, -97.7431, "Austin, Texas"],
        "los angeles": [34.0522, -118.2437, "Los Angeles, California"],
        "atlnata": [33.7490, -84.3880, "Atlanta, Georgia"],
    },
    "Congo, Democratic Rep.": {
        "kamoto copper": [-10.7833, 25.4667, "Kolwezi, Lualaba"],
        "tenke fungurume": [-10.6167, 26.1333, "Fungurume, Lualaba"],
        "mutanda mining": [-10.6667, 25.9500, "Kolwezi, Lualaba"],
        "mining company katanga": [-11.6647, 27.4794, "Lubumbashi, Haut-Katanga"],
        "congo cobalt": [-10.7833, 25.4667, "Kolwezi, Lualaba"],
        "mck trucks": [-11.6647, 27.4794, "Lubumbashi, Haut-Katanga"],
    },
    "Peru": {
        "southern peru copper": [-17.1939, -70.9347, "Toquepala, Tacna"],
        "posada peru": [-12.0464, -77.0428, "Lima"],
        "tream peru": [-12.0464, -77.0428, "Lima"],
    },
    "Canada": {
        "handy & harman": [43.6532, -79.3832, "Toronto, Ontario"],
        "amvex": [43.6532, -79.3832, "Toronto, Ontario"],
        "manac": [45.5017, -73.5673, "Montréal, Québec"],
    },
    "Australia": {
        "syrah resources": [-37.8136, 144.9631, "Melbourne, Victoria"],
    },
    "Korea, South": {
        "korea": [37.5665, 126.9780, "Seoul"],
    },
    "Egypt": {
        "egypt": [30.0444, 31.2357, "Cairo"],
    },
    "Hong Kong": {
        "hong kong": [22.3193, 114.1694, "Hong Kong"],
    }
}

# 4. US State Centroid Coordinates for fallback mapping
us_state_coords = {
    "Texas": [31.9686, -99.9018], "California": [36.7783, -119.4179], "Florida": [27.6648, -81.5158],
    "Georgia": [32.1574, -82.9071], "New York": [40.7128, -74.0060], "Arizona": [34.0489, -111.0937],
    "Washington": [47.7511, -120.7401], "Illinois": [40.6331, -89.3985], "Pennsylvania": [41.2033, -77.1945],
    "Ohio": [40.4173, -82.9071], "Michigan": [44.3148, -85.6024], "Minnesota": [46.7296, -94.6859],
    "Montana": [46.8797, -110.3626], "Maryland": [39.0458, -76.6413], "North Carolina": [35.7596, -79.0193],
    "Virginia": [37.4316, -78.6569], "Alabama": [32.3182, -86.9023], "Nevada": [38.8026, -116.4194],
    "Utah": [39.3210, -111.0937], "Colorado": [39.5501, -105.7821], "Louisiana": [30.9843, -91.9623],
    "Massachusetts": [42.4072, -71.3824], "Indiana": [40.2672, -86.1349], "Tennessee": [35.5175, -86.5804]
}

country_zh = {
    "United States": "美国", "Mexico": "墨西哥", "China": "中国", "Congo, Democratic Rep.": "刚果(金)",
    "Brazil": "巴西", "Canada": "加拿大", "Peru": "秘鲁", "Australia": "澳大利亚", "India": "印度",
    "Saudi Arabia": "沙特阿拉伯", "South Africa": "南非", "Germany": "德国", "France": "法国",
    "United Kingdom": "英国", "Italy": "意大利", "United Arab Emirates": "阿联酋", "Korea, South": "韩国",
    "Greece": "希腊", "Malaysia": "马来西亚", "Egypt": "埃及", "El Salvador": "萨尔瓦多",
    "Mauritania": "毛里塔尼亚", "Netherlands": "荷兰", "Multiple - Countries": "多国/地区(未指定)",
    "Chile": "智利", "Hong Kong": "中国", "Paraguay": "巴拉圭",
    "Ireland": "爱尔兰", "Israel": "以色列", "Nigeria": "尼日利亚"
}

desc_dict = {
    'Copper Wire (Except Mechanical) Drawing': '铜丝拉丝',
    'Aluminum Extruded Products': '铝挤压产品',
    'Recyclable Material Merchant Wholesalers': '可回收材料批发',
    'Metal Service Centers and Other Metal Merchant Wholesalers': '金属服务中心与批发',
    'Copper Rolling, Drawing, Extruding, and Alloying': '铜材压延、拉丝、挤压及合金制造',
    'Mining Machinery and Equipment Manufacturing': '采矿机械及设备制造',
    'Alumina Refining and Primary Aluminum Production': '氧化铝精炼及原铝生产',
    'Primary Smelting And Refining Of Copper': '铜原冶炼与精炼',
    'Aluminum Extruded Product Manufacturing': '铝挤压产品制造',
    'Automobile Manufacturing': '汽车制造',
    'Nonferrous (Except Aluminum) Die-Casting Foundrie': '非铁金属(除铝外)压铸成型',
    'Nonferrous Metal (except Copper and Aluminum) Rolling, Drawing, and Extrudi': '非铁金属(除铜铝)压延及拉丝',
    'Medicinal and Botanical Manufacturing': '医药及植物药制造',
    'Aluminum Foundries (except Die-Casting)': '铝铸造(非压铸)',
    'Carbon and Graphite Products': '碳和石墨产品',
    'Carbon and Graphite Product Manufacturing': '碳和石墨产品制造',
    'Steel Wire Drawing': '钢丝拉丝',
    'All Other Miscellaneous Fabricated Metal Product Manufacturing': '其他各类金属制品制造',
    'Copper Foundries (Except Die-Casting)': '铜铸造(非压铸)',
    'Other Aluminum Rolling, Drawing, and Extruding': '其他铝压延、拉丝及挤压',
    'Primary Aluminum Production': '原铝生产',
    'Aluminum Sheet, Plate, and Foil Manufacturing': '铝板、薄板和箔材制造',
    'All Other Fabricated Metal Product Manufacturing': '其他结构金属制品制造',
    'Aluminum Die-Casting Foundries': '铝压铸压铸厂',
    'Secondary Smelting and Alloying of Aluminum': '二次铝冶炼与合金制造',
    'Secondary Smelting, Refining, and Alloying of Nonferrous Metal (except Copp': '非铁金属二次冶炼及精炼',
    'Steam - Gas - and Hydraulic Turbines - and Turbine Ge': '蒸汽, 燃气及水轮机发电',
    'Copper Ore And Nickel Ore Mining': '铜矿与镍矿开采',
    'Rolling - Drawing - and Extruding of Copper': '铜材压延、拉丝及挤压'
}

program_zh = {
    "Guarantee": "担保",
    "Insurance": "保险",
    "Loan": "贷款",
    "Working Capital": "营运资金",
    "Working Capital Guarantee": "营运资金担保"
}

decision_zh = {
    "Approved": "已批准",
    "Declined": "已拒绝"
}

def clean_entity_name(name):
    if not name or name in ["未知", "N/A", "None"]: return name
    
    # Standardize common bank synonyms first
    name_lower = name.lower()
    if "pnc bank" in name_lower: return "Pnc Bank, N.A."
    if "jpmorgan chase" in name_lower: return "Jpmorgan Chase Bank, N.A."
    if "wells fargo" in name_lower: return "Wells Fargo Bank, N.A."
    if "bank of america" in name_lower: return "Bank of America, N.A."
    if "citibank" in name_lower: return "Citibank, N.A."
    if "banco monex" in name_lower: return "Banco Monex, S.A."
    if "hsbc" in name_lower: return "HSBC Bank, N.A."
    if "standard chartered" in name_lower: return "Standard Chartered Bank"
    if "bnp paribas" in name_lower: return "BNP Paribas"
    
    # Normalize punctuation: replace ",N,A" or ", N, A" or "National Association" variants
    name = re.sub(r'[,.\s]+N[,.\s]*A[,.\s]*$', ', N.A.', name, flags=re.IGNORECASE)
    name = re.sub(r'[,.\s]+National Association', ', N.A.', name, flags=re.IGNORECASE)
    
    # Remove trailing/leading periods, commas, and whitespace
    name = name.strip().strip(',').strip('.')
    # Title cases for consistency
    name = name.title()
    name = name.replace("Usa", "USA").replace("Llc", "LLC").replace("Inc", "Inc.")
    name = name.replace("..", ".") # fix double dots
    return name.strip()

def translate_desc(text):
    if not text or text == "N/A": return "未指定"
    if text in desc_dict: return desc_dict[text]
    zh_text = text.lower()
    zh_text = zh_text.replace("manufacturing", "制造").replace("equipment", "设备").replace("mining", "采矿")
    zh_text = zh_text.replace("copper", "铜").replace("aluminum", "铝").replace("graphite", "石墨")
    zh_text = zh_text.replace("machinery", "机械").replace("products", "产品")
    return zh_text.title()

results = []
summary = {
    "total_amount": 0, "count": 0, "by_year": {}, "by_country": {}, "by_mineral": {}
}

with open("Data.Gov+-+FY25+Q4.csv", mode='r', encoding='utf-8-sig') as f:
    reader = csv.DictReader(f)
    for row in reader:
        desc = row.get("Product Description") or "N/A"
        exporter = clean_entity_name(row.get("Primary Exporter") or "未知")
        borrower = clean_entity_name(row.get("Primary Borrower") or "未知")
        orig_country = row.get("Country", "")
        naics = str(row.get("Primary Export Product NAICS/SIC code", "")).strip()

        # Add generic exclusion for rows with no clear entity or country
        if "multiple" in orig_country.lower() or "multiple" in borrower.lower() or "multiple" in exporter.lower():
            continue

        text_to_search = f"{desc} {exporter} {borrower}".lower()
        
        matched_vip_key = None
        for vip in vip_companies:
            if vip in text_to_search:
                matched_vip_key = vip
                break
        is_vip = matched_vip_key is not None
        is_valid_naics = not naics or naics == 'N/A' or naics == 'None' or naics.startswith(valid_naics_prefixes)
        
        found_minerals_set = set()
        
        # Super NAICS direct pass
        if naics.startswith('3313') or naics == '3354':
            found_minerals_set.add("Aluminum")
        if naics.startswith('33142') or naics == '3351' or naics == '212234':
            found_minerals_set.add("Copper")
            if naics == '212234': found_minerals_set.add("Nickel")
        if naics in ['335991', '3624']:
            found_minerals_set.add("Graphite")
            
        if is_vip or is_valid_naics:
            for mineral, pattern in keywords_en.items():
                if re.search(pattern, text_to_search):
                    found_minerals_set.add(mineral)
        
        # VIP fallback: if company is VIP but no keyword matched, use default mineral mapping
        if is_vip and not found_minerals_set:
            found_minerals_set.update(vip_mineral_map[matched_vip_key])
                    
        # Filter fake positives (if they weren't in direct NAICS matches and didn't match keyword, list is empty)
        if found_minerals_set:
            zh_minerals = [mineral_zh[m] for m in found_minerals_set]
            
            amount_str = row.get("Approved/Declined Amount", "0").replace(",", "").replace("$", "")
            try: amount = float(amount_str)
            except ValueError: amount = 0
            
            year = row.get("Fiscal Year")
            orig_country = row.get("Country", "Multiple - Countries")
            country_translation = country_zh.get(orig_country, orig_country)
            
            program_orig = row.get("Program", "")
            decision_orig = row.get("Decision", "")
            decision_date = row.get("Decision Date", "未知")
            term_orig = row.get("Term", "未知")
            psor = clean_entity_name(row.get("Primary Source of Repayment (PSOR)", "未知"))
            
            # Additional Entity & Network fields
            lender = clean_entity_name(row.get("Primary Lender", "未知"))
            applicant = clean_entity_name(row.get("Primary Applicant", "未知"))
            exporter_state = row.get("Primary Exporter State Name", "未知")
            deal_number = row.get("Deal Number", "未知")
            deal_cancelled = row.get("Deal Cancelled", "No")
            
            disbursed_str = row.get("Disbursed/Shipped Amount", "0").replace(",", "").replace("$", "")
            try: disbursed_amount = float(disbursed_str)
            except ValueError: disbursed_amount = 0
            
            # City-level coordinate lookup (Multi-tier)
            city_lat, city_lon, city_name = None, None, None
            borrower_lower = borrower.lower()
            exporter_lower = exporter.lower()
            
            # 1. Tier 1: Exact Entity/City Match
            if orig_country in entity_city_coords:
                country_mappings = entity_city_coords[orig_country]
                for key, coords in country_mappings.items():
                    if key in borrower_lower or key in exporter_lower:
                        city_lat, city_lon, city_name = coords[0], coords[1], coords[2]
                        break
            
            # 2. Tier 2: USA State-Level Fallback (if no entity match)
            if not city_lat and exporter_state != "未知":
                if exporter_state in us_state_coords:
                    city_lat, city_lon = us_state_coords[exporter_state]
                    city_name = f"{exporter_state} (州中心)"
            
            # 3. Tier 3: Specific fallback for Hong Kong
            if not city_lat and orig_country == "Hong Kong":
                city_lat, city_lon, city_name = 22.3193, 114.1694, "香港"

            project_data = {
                "year": year,
                "country": country_translation,
                "orig_country": orig_country, 
                "amount": amount,
                "disbursed": disbursed_amount,
                "description": translate_desc(desc),
                "minerals": zh_minerals,
                "exporter": exporter,
                "exporter_state": exporter_state,
                "borrower": borrower,
                "psor": psor,
                "lender": lender,
                "applicant": applicant,
                "term": term_orig,
                "program": program_zh.get(program_orig, program_orig),
                "decision": decision_zh.get(decision_orig, decision_orig),
                "date": decision_date,
                "naics": naics,
                "deal_number": deal_number,
                "deal_cancelled": deal_cancelled,
                "city_coords": [city_lat, city_lon] if city_lat else None,
                "city_name": city_name
            }
            results.append(project_data)
            
            summary["total_amount"] += amount
            summary["count"] += 1
            summary["by_year"][year] = summary["by_year"].get(year, 0) + amount
            summary["by_country"][country_translation] = summary["by_country"].get(country_translation, 0) + amount
            for m in zh_minerals:
                summary["by_mineral"][m] = summary["by_mineral"].get(m, 0) + amount

results.sort(key=lambda x: x["amount"], reverse=True)

zh_country_coords = {}
for en_name, zh_name in country_zh.items():
    if en_name in country_coords:
        if zh_name not in zh_country_coords:
            zh_country_coords[zh_name] = country_coords[en_name]

country_stats = {}
for p in results:
    c = p['country']
    if c not in country_stats:
        country_stats[c] = {'count': 0, 'minerals': {}, 'top_projects': []}
    country_stats[c]['count'] += 1
    for m in p['minerals']:
        country_stats[c]['minerals'][m] = country_stats[c]['minerals'].get(m, 0) + 1
    
    if len(country_stats[c]['top_projects']) < 5:
        country_stats[c]['top_projects'].append({
            "date": p["date"],
            "entity": p["exporter"] if p["country"] == "美国" else p["borrower"],
            "amount": p["amount"],
            "program": p["program"]
        })

output = {
    "summary": summary,
    "top_projects": results,
    "all_projects_count": len(results),
    "country_coords": zh_country_coords,
    "country_stats": country_stats
}

with open("data.js", "w", encoding='utf-8') as f:
    f.write("window.dashboardData = ")
    json.dump(output, f, ensure_ascii=False, indent=2)
    f.write(";\n")
print(f"Data updated. Processed {len(results)} valid critical mineral projects.")
