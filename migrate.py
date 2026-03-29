import csv
import os

cat_file = 'categories.csv'
data_files = ['data.csv', 'data_backup.csv']

cat_map = {}
with open(cat_file, 'r', encoding='utf-8') as f:
    for row in csv.DictReader(f):
        cat_map[(row['type'], row['name'])] = row['id']

for df in data_files:
    if not os.path.exists(df): continue
    
    with open(df, 'r', encoding='utf-8') as f:
        reader = csv.DictReader(f)
        if 'categoryId' in reader.fieldnames:
            print(f"{df} is already migrated.")
            continue
        data = list(reader)
            
    for row in data:
        cat_name = row.pop('category', None)
        cat_type = row.get('type')
        key = (cat_type, cat_name)
        if key in cat_map:
            row['categoryId'] = cat_map[key]
        else:
            # Maybe the user changed category name in the CSV manually. 
            # We assign to an arbitrary one or empty.
            row['categoryId'] = ''

    new_fieldnames = ['id', 'type', 'categoryId', 'month', 'amount', 'date']
    
    with open(df, 'w', encoding='utf-8', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=new_fieldnames)
        writer.writeheader()
        writer.writerows(data)
    print(f"Migrated {df}")
