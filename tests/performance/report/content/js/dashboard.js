/*
   Licensed to the Apache Software Foundation (ASF) under one or more
   contributor license agreements.  See the NOTICE file distributed with
   this work for additional information regarding copyright ownership.
   The ASF licenses this file to You under the Apache License, Version 2.0
   (the "License"); you may not use this file except in compliance with
   the License.  You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
*/
var showControllersOnly = false;
var seriesFilter = "";
var filtersOnlySampleSeries = true;

/*
 * Add header in statistics table to group metrics by category
 * format
 *
 */
function summaryTableHeader(header) {
    var newRow = header.insertRow(-1);
    newRow.className = "tablesorter-no-sort";
    var cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 1;
    cell.innerHTML = "Requests";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 3;
    cell.innerHTML = "Executions";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 7;
    cell.innerHTML = "Response Times (ms)";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 1;
    cell.innerHTML = "Throughput";
    newRow.appendChild(cell);

    cell = document.createElement('th');
    cell.setAttribute("data-sorter", false);
    cell.colSpan = 2;
    cell.innerHTML = "Network (KB/sec)";
    newRow.appendChild(cell);
}

/*
 * Populates the table identified by id parameter with the specified data and
 * format
 *
 */
function createTable(table, info, formatter, defaultSorts, seriesIndex, headerCreator) {
    var tableRef = table[0];

    // Create header and populate it with data.titles array
    var header = tableRef.createTHead();

    // Call callback is available
    if(headerCreator) {
        headerCreator(header);
    }

    var newRow = header.insertRow(-1);
    for (var index = 0; index < info.titles.length; index++) {
        var cell = document.createElement('th');
        cell.innerHTML = info.titles[index];
        newRow.appendChild(cell);
    }

    var tBody;

    // Create overall body if defined
    if(info.overall){
        tBody = document.createElement('tbody');
        tBody.className = "tablesorter-no-sort";
        tableRef.appendChild(tBody);
        var newRow = tBody.insertRow(-1);
        var data = info.overall.data;
        for(var index=0;index < data.length; index++){
            var cell = newRow.insertCell(-1);
            cell.innerHTML = formatter ? formatter(index, data[index]): data[index];
        }
    }

    // Create regular body
    tBody = document.createElement('tbody');
    tableRef.appendChild(tBody);

    var regexp;
    if(seriesFilter) {
        regexp = new RegExp(seriesFilter, 'i');
    }
    // Populate body with data.items array
    for(var index=0; index < info.items.length; index++){
        var item = info.items[index];
        if((!regexp || filtersOnlySampleSeries && !info.supportsControllersDiscrimination || regexp.test(item.data[seriesIndex]))
                &&
                (!showControllersOnly || !info.supportsControllersDiscrimination || item.isController)){
            if(item.data.length > 0) {
                var newRow = tBody.insertRow(-1);
                for(var col=0; col < item.data.length; col++){
                    var cell = newRow.insertCell(-1);
                    cell.innerHTML = formatter ? formatter(col, item.data[col]) : item.data[col];
                }
            }
        }
    }

    // Add support of columns sort
    table.tablesorter({sortList : defaultSorts});
}

$(document).ready(function() {

    // Customize table sorter default options
    $.extend( $.tablesorter.defaults, {
        theme: 'blue',
        cssInfoBlock: "tablesorter-no-sort",
        widthFixed: true,
        widgets: ['zebra']
    });

    var data = {"OkPercent": 100.0, "KoPercent": 0.0};
    var dataset = [
        {
            "label" : "FAIL",
            "data" : data.KoPercent,
            "color" : "#FF6347"
        },
        {
            "label" : "PASS",
            "data" : data.OkPercent,
            "color" : "#9ACD32"
        }];
    $.plot($("#flot-requests-summary"), dataset, {
        series : {
            pie : {
                show : true,
                radius : 1,
                label : {
                    show : true,
                    radius : 3 / 4,
                    formatter : function(label, series) {
                        return '<div style="font-size:8pt;text-align:center;padding:2px;color:white;">'
                            + label
                            + '<br/>'
                            + Math.round10(series.percent, -2)
                            + '%</div>';
                    },
                    background : {
                        opacity : 0.5,
                        color : '#000'
                    }
                }
            }
        },
        legend : {
            show : true
        }
    });

    // Creates APDEX table
    createTable($("#apdexTable"), {"supportsControllersDiscrimination": true, "overall": {"data": [0.9994671059005911, 500, 1500, "Total"], "isController": false}, "titles": ["Apdex", "T (Toleration threshold)", "F (Frustration threshold)", "Label"], "items": [{"data": [1.0, 500, 1500, "KB1 - POST /api/auth/login"], "isController": false}, {"data": [1.0, 500, 1500, "KB3 20 VUs - GET /api/search"], "isController": false}, {"data": [1.0, 500, 1500, "KB1 - GET /api/search"], "isController": false}, {"data": [0.9583333333333334, 500, 1500, "KB2 - 3. POST /api/posts/:postId/comments (Create Comment)"], "isController": false}, {"data": [0.9583333333333334, 500, 1500, "KB2 - 2. POST /api/posts (Create Post)"], "isController": false}, {"data": [1.0, 500, 1500, "KB3 100 VUs - GET /api/search"], "isController": false}, {"data": [1.0, 500, 1500, "KB1 - GET /api/posts (Newsfeed)"], "isController": false}, {"data": [1.0, 500, 1500, "KB1 - GET /api/notifications"], "isController": false}, {"data": [1.0, 500, 1500, "KB3 50 VUs - GET /api/search"], "isController": false}, {"data": [0.9916666666666667, 500, 1500, "KB2 - 1. POST /api/auth/login"], "isController": false}]}, function(index, item){
        switch(index){
            case 0:
                item = item.toFixed(3);
                break;
            case 1:
            case 2:
                item = formatDuration(item);
                break;
        }
        return item;
    }, [[0, 0]], 3);

    // Create statistics table
    createTable($("#statisticsTable"), {"supportsControllersDiscrimination": true, "overall": {"data": ["Total", 10321, 0, 0.0, 32.08516616606928, 6, 587, 20.0, 53.0, 73.0, 324.0, 39.614335008079465, 846.1967119233545, 10.032576646982964], "isController": false}, "titles": ["Label", "#Samples", "FAIL", "Error %", "Average", "Min", "Max", "Median", "90th pct", "95th pct", "99th pct", "Transactions/s", "Received", "Sent"], "items": [{"data": ["KB1 - POST /api/auth/login", 30, 0, 0.0, 354.66666666666663, 314, 457, 347.0, 411.40000000000003, 432.24999999999994, 457.0, 2.1079258010118043, 3.4789009801854975, 0.6360830786256324], "isController": false}, {"data": ["KB3 20 VUs - GET /api/search", 1135, 0, 0.0, 17.806167400881066, 11, 217, 15.0, 20.0, 23.200000000000045, 88.5600000000004, 19.181369566686946, 29.053031443292436, 3.9524111118856893], "isController": false}, {"data": ["KB1 - GET /api/search", 487, 0, 0.0, 25.92197125256674, 15, 311, 20.0, 30.0, 63.19999999999993, 136.56000000000006, 8.619621586222765, 13.047278768208287, 4.292975594700791], "isController": false}, {"data": ["KB2 - 3. POST /api/posts/:postId/comments (Create Comment)", 60, 0, 0.0, 196.0, 75, 579, 153.5, 454.8999999999999, 530.9499999999999, 579.0, 3.286770747740345, 4.633415930566968, 1.8024278451109286], "isController": false}, {"data": ["KB2 - 2. POST /api/posts (Create Post)", 60, 0, 0.0, 216.65000000000006, 82, 587, 135.5, 495.09999999999997, 542.15, 587.0, 3.3305578684429644, 5.062675634887594, 1.9175101477935053], "isController": false}, {"data": ["KB3 100 VUs - GET /api/search", 4813, 0, 0.0, 31.913359650945377, 11, 205, 25.0, 55.0, 69.0, 112.0, 81.84956549835893, 123.97331649214327, 16.86548664077513], "isController": false}, {"data": ["KB1 - GET /api/posts (Newsfeed)", 500, 0, 0.0, 58.87, 33, 386, 47.0, 76.0, 152.39999999999986, 276.9000000000001, 8.671973914702464, 3423.139787070521, 4.259768436616543], "isController": false}, {"data": ["KB1 - GET /api/notifications", 480, 0, 0.0, 10.831250000000002, 6, 229, 8.0, 11.0, 21.849999999999966, 108.38, 8.575716429643393, 159.78490082094618, 4.279483491745873], "isController": false}, {"data": ["KB3 50 VUs - GET /api/search", 2696, 0, 0.0, 19.706602373887247, 11, 253, 17.0, 26.0, 31.0, 64.0, 45.362767532642344, 68.70864496399246, 9.347210888073764], "isController": false}, {"data": ["KB2 - 1. POST /api/auth/login", 60, 0, 0.0, 359.26666666666665, 318, 505, 349.5, 427.29999999999995, 448.4, 505.0, 3.3396415451408212, 5.511713096960926, 1.588286555159746], "isController": false}]}, function(index, item){
        switch(index){
            // Errors pct
            case 3:
                item = item.toFixed(2) + '%';
                break;
            // Mean
            case 4:
            // Mean
            case 7:
            // Median
            case 8:
            // Percentile 1
            case 9:
            // Percentile 2
            case 10:
            // Percentile 3
            case 11:
            // Throughput
            case 12:
            // Kbytes/s
            case 13:
            // Sent Kbytes/s
                item = item.toFixed(2);
                break;
        }
        return item;
    }, [[0, 0]], 0, summaryTableHeader);

    // Create error table
    createTable($("#errorsTable"), {"supportsControllersDiscrimination": false, "titles": ["Type of error", "Number of errors", "% in errors", "% in all samples"], "items": []}, function(index, item){
        switch(index){
            case 2:
            case 3:
                item = item.toFixed(2) + '%';
                break;
        }
        return item;
    }, [[1, 1]]);

        // Create top5 errors by sampler
    createTable($("#top5ErrorsBySamplerTable"), {"supportsControllersDiscrimination": false, "overall": {"data": ["Total", 10321, 0, "", "", "", "", "", "", "", "", "", ""], "isController": false}, "titles": ["Sample", "#Samples", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors", "Error", "#Errors"], "items": [{"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}, {"data": [], "isController": false}]}, function(index, item){
        return item;
    }, [[0, 0]], 0);

});
