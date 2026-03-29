import csv
import os

target_files = ['data.csv', 'data_backup.csv']

for file_path in target_files:
    if not os.path.exists(file_path): continue
    
    with open(file_path, 'r', encoding='utf-8') as f:
        reader = csv.DictReader(f)
        if 'detail' in reader.fieldnames:
            print(f"{file_path} is already migrated.")
            continue
        data = list(reader)
        
    for row in data:
        row['detail'] = ''
        
    new_fieldnames = ['id', 'type', 'categoryId', 'detail', 'month', 'amount', 'date']
    
    with open(file_path, 'w', encoding='utf-8', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=new_fieldnames)
        writer.writeheader()
        writer.writerows(data)
    print(f"Migrated {file_path}")
